"""Git-Bundle direkt vom Server streamen, ohne lokalen Klon (Git-Protokoll v2, upload-pack).

Fuer Repositories, deren Mirror nicht mehr auf die Platte des Runners passt. Der Server liefert
ein Pack mit allen Objekten, die von den gewuenschten Refs erreichbar sind, ausser denen, die von
den angegebenen "have"-Commits erreichbar sind. Ohne "thin-pack" ist das Pack in sich geschlossen.
Das Ergebnis ist ein gewoehnliches Git-Bundle v2 (Kopf + Pack) auf stdout, z. B. direkt in
`restic backup --stdin`. Nichts davon liegt auf der Platte.

  git_stream.py ls-refs <url> <refs.txt> <peeled.txt>
      alle Refs des Servers (ohne HEAD): "<oid> <ref>"; peeled.txt: "<commit> <ref>" (Tags aufgeloest)
  git_stream.py bundle <url> <refs.txt> <haves.txt> <status.json>
      Bundle auf stdout. haves.txt: Commits des letzten gesicherten Stands (leer = Voll-Bundle);
      sie stehen als Voraussetzungen im Bundle-Kopf. status.json danach: sha256 (ganzes Bundle),
      bytes, objects, trailerOk. Exit 0 nur, wenn das Pack vollstaendig und die SHA-1-Pruefsumme
      des Packs (Trailer) stimmt.

URL: https://... (Lesetoken aus VU_GITHUB_TOKEN, nur als Header, nie im Log) oder file://<pfad>
(Tests: git upload-pack --stateless-rpc).
"""
import base64
import hashlib
import json
import os
import subprocess
import sys
import urllib.request

AGENT = "agent=vu-backup/1\n"


def pkt(data):
    if isinstance(data, str):
        data = data.encode()
    return b"%04x" % (len(data) + 4) + data


FLUSH, DELIM = b"0000", b"0001"


class Transport:
    """Ein Aufruf = eine zustandslose Anfrage an upload-pack (v2)."""

    def __init__(self, url):
        self.url = url.rstrip("/")

    def request(self, body):
        if self.url.startswith("file://"):
            env = dict(os.environ, GIT_PROTOCOL="version=2")
            p = subprocess.Popen(["git", "upload-pack", "--stateless-rpc", self.url[7:]],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
            p.stdin.write(body)
            p.stdin.close()
            return p.stdout, p
        headers = {"Content-Type": "application/x-git-upload-pack-request",
                   "Accept": "application/x-git-upload-pack-result", "Git-Protocol": "version=2",
                   "User-Agent": "git/2.43.0 vu-backup"}
        token = os.environ.get("VU_GITHUB_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if token:
            headers["Authorization"] = "Basic " + base64.b64encode(f"x-access-token:{token}".encode()).decode()
        url = self.url if self.url.endswith(".git") else self.url + ".git"
        req = urllib.request.Request(url + "/git-upload-pack", data=body, headers=headers, method="POST")
        try:
            resp = urllib.request.urlopen(req, timeout=600)
        except urllib.error.HTTPError as err:
            sys.exit(f"upload-pack: HTTP {err.code}")
        return resp, None


def read_exact(stream, n):
    buf = b""
    while len(buf) < n:
        chunk = stream.read(n - len(buf))
        if not chunk:
            raise EOFError("Verbindung vorzeitig beendet")
        buf += chunk
    return buf


def read_pkt(stream):
    """-> bytes, oder None fuer flush/delim/response-end."""
    size = int(read_exact(stream, 4), 16)
    if size in (0, 1, 2):
        return None
    return read_exact(stream, size - 4)


def ls_refs(url, refs_out, peeled_out):
    body = pkt("command=ls-refs\n") + pkt(AGENT) + DELIM + pkt("peel\n") + FLUSH
    stream, proc = Transport(url).request(body)
    refs, peeled = [], []
    while True:
        line = read_pkt(stream)
        if line is None:
            break
        parts = line.decode().rstrip("\n").split(" ")
        oid, name = parts[0], parts[1]
        if name == "HEAD" or oid == "unborn":
            continue
        peel = next((p[7:] for p in parts[2:] if p.startswith("peeled:")), oid)
        refs.append(f"{oid} {name}")
        peeled.append(f"{peel} {name}")
    if proc:
        proc.wait()
    if not refs:
        sys.exit("ls-refs: keine Refs erhalten")
    open(refs_out, "w").write("\n".join(sorted(refs, key=lambda l: l.split(" ", 1)[1])) + "\n")
    open(peeled_out, "w").write("\n".join(sorted(peeled, key=lambda l: l.split(" ", 1)[1])) + "\n")
    print(len(refs))


def bundle(url, refs_file, haves_file, status_file):
    refs = [l.split(" ", 1) for l in open(refs_file).read().split("\n") if l.strip()]
    haves = sorted({l.split(" ")[0] for l in open(haves_file).read().split("\n") if l.strip()}) if os.path.exists(haves_file) else []
    wants = sorted({oid for oid, _ in refs})
    head = "# v2 git bundle\n" + "".join(f"-{h}\n" for h in haves) + "".join(f"{oid} {name}\n" for oid, name in refs) + "\n"
    body = pkt("command=fetch\n") + pkt(AGENT) + DELIM + pkt("ofs-delta\n") + pkt("no-progress\n")
    body += b"".join(pkt(f"want {w}\n") for w in wants) + b"".join(pkt(f"have {h}\n") for h in haves)
    body += pkt("done\n") + FLUSH
    stream, proc = Transport(url).request(body)

    out = sys.stdout.buffer
    total = hashlib.sha256()
    sha1 = hashlib.sha1()
    pending = b""
    nbytes = 0
    first = b""
    in_pack = False
    total.update(head.encode())
    out.write(head.encode())
    nbytes += len(head)
    while True:
        line = read_pkt(stream)
        if line is None:
            if in_pack:
                break
            continue                          # Abschnittsgrenzen vor dem Pack
        if not in_pack:
            if line.rstrip(b"\n") == b"packfile":
                in_pack = True
            elif line.rstrip(b"\n") in (b"acknowledgments", b"shallow-info", b"wanted-refs") or line.startswith((b"ACK", b"NAK", b"ready")):
                pass
            elif line.startswith(b"ERR"):
                sys.exit("upload-pack: " + line.decode(errors="replace").strip()[:200])
            continue
        band, data = line[0], line[1:]
        cut = int(os.environ.get("VU_TEST_STREAM_CUT_BYTES") or 0)   # nur Tests: Verbindungsabbruch nachstellen
        if cut and nbytes + len(data) > cut:
            out.write(data[:max(0, cut - nbytes)]); out.flush()
            raise SystemExit("upload-pack: Verbindung abgebrochen (Test)")
        if band == 3:
            sys.exit("upload-pack: " + data.decode(errors="replace").strip()[:200])
        if band != 1:
            continue                          # Fortschritt
        out.write(data)
        total.update(data)
        nbytes += len(data)
        if len(first) < 12:
            first += data[:12 - len(first)]
        buf = pending + data
        sha1.update(buf[:-20])
        pending = buf[-20:]
    out.flush()
    if proc:
        proc.wait()
    ok = len(first) == 12 and first[:4] == b"PACK" and len(pending) == 20 and sha1.digest() == pending
    objects = int.from_bytes(first[8:12], "big") if len(first) == 12 else -1
    json.dump({"sha256": total.hexdigest(), "bytes": nbytes, "objects": objects, "trailerOk": ok,
               "prerequisites": len(haves), "refs": len(refs)}, open(status_file, "w"))
    if not ok:
        sys.exit("Pack unvollstaendig oder Pruefsumme (Trailer) falsch")


def main():
    if len(sys.argv) == 5 and sys.argv[1] == "ls-refs":
        ls_refs(*sys.argv[2:])
    elif len(sys.argv) == 6 and sys.argv[1] == "bundle":
        bundle(*sys.argv[2:])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
