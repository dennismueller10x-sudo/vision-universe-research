"""The workflows must only call commands that actually exist.

This exists because of a real defect: the integration renamed the CLI's
`snapshot` command to `canonical`, and the update workflow kept calling
`snapshot`. Nothing caught it — the workflow had never run, and a workflow is
not executed by any test suite. The first live run would have failed at the
last step, after the expensive SEC ingest had already happened.

These tests read the workflow files as data and check every command they invoke
against the real CLI parser.
"""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ROOT / ".github" / "workflows"
SEC_WORKFLOWS = ("update-sec-fundamentals.yml", "sec-fundamentals-ci.yml",
                 "sec-fundamentals-universe.yml")


# Gebuendelte Workflows (core/registry/workflow-bundles.json): Datei -> (Buendel, Teil).
BUNDLED = {"update-sec-fundamentals.yml": ("pipeline-weekly.yml", "sec-fundamentals"),
           "sec-fundamentals-ci.yml": ("ci.yml", "sec-fundamentals")}


def workflow_part(bundle, teil):
    """Text eines Teils aus einer Buendeldatei (wie scripts/ci/lib/workflow-part.mjs)."""
    out, in_part = [], False
    for line in (WORKFLOWS / bundle).read_text(encoding="utf-8").split("\n"):
        comment = re.match(r"^  # --- ([A-Za-z0-9_-]+):", line)
        head = re.match(r"^  ([A-Za-z0-9_-]+):\s*$", line)
        if comment:
            in_part = comment.group(1) == teil
        elif head:
            in_part = head.group(1) == teil or (in_part and head.group(1).startswith(teil + "-"))
        if in_part:
            out.append(line)
    if not out:
        raise AssertionError("Teil %s fehlt in %s" % (teil, bundle))
    return "\n".join(out) + "\n"


def workflow_text(name):
    if name in BUNDLED:
        return workflow_part(*BUNDLED[name])
    return (WORKFLOWS / name).read_text(encoding="utf-8")


class CliCommandTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from quant.cli import build_parser
        parser = build_parser()
        subparsers = [action for action in parser._actions
                      if hasattr(action, "choices") and action.choices]
        cls.commands = set(subparsers[0].choices) if subparsers else set()

    def test_the_parser_exposes_commands(self):
        self.assertTrue(self.commands)

    def test_every_cli_command_used_by_a_workflow_exists(self):
        # Only an actual invocation counts. `python3` in front, and the command
        # must not be the head of a path: a step that merely LISTS
        # `scripts/quant/cli.py providers/sec/adapter.js` as files to check is
        # not calling `cli.py providers`, and reporting it as a missing command
        # would send the next reader after a bug that does not exist.
        pattern = re.compile(r"python3?\s+\S*cli\.py\s+([a-z][a-z-]*)(?![\w./-])")
        for name in SEC_WORKFLOWS:
            for command in pattern.findall(workflow_text(name)):
                with self.subTest(workflow=name, command=command):
                    self.assertIn(command, self.commands,
                                  f"{name} calls `cli.py {command}`, which the CLI "
                                  f"does not define. Known: {sorted(self.commands)}")

    def test_every_python_script_a_workflow_calls_exists(self):
        pattern = re.compile(r"python3?\s+(scripts/[\w./-]+\.py)")
        for name in SEC_WORKFLOWS:
            for script in set(pattern.findall(workflow_text(name))):
                with self.subTest(workflow=name, script=script):
                    self.assertTrue((ROOT / script).exists(), f"{script} missing")

    def test_every_node_script_a_workflow_calls_exists(self):
        pattern = re.compile(r"node\s+(scripts/[\w./-]+\.mjs)")
        for name in SEC_WORKFLOWS:
            for script in pattern.findall(workflow_text(name)):
                with self.subTest(workflow=name, script=script):
                    self.assertTrue((ROOT / script).exists(), f"{script} missing")

    def test_referenced_config_files_exist(self):
        pattern = re.compile(r"(quant/config/[\w.-]+\.json)")
        for name in SEC_WORKFLOWS:
            for path in set(pattern.findall(workflow_text(name))):
                with self.subTest(workflow=name, path=path):
                    self.assertTrue((ROOT / path).exists(), f"{path} missing")

    def test_the_live_workflow_runs_the_full_documented_chain(self):
        """Ingest -> canonical -> coverage -> checks -> gates -> export."""
        text = workflow_text("update-sec-fundamentals.yml")
        for command in ("resolve", "ingest", "canonical", "coverage", "gates", "export"):
            with self.subTest(command=command):
                self.assertRegex(text, rf"cli\.py {command}\b")
        self.assertIn("run-sec-gates.mjs", text)

    def test_the_universe_is_resolved_before_the_expensive_ingest(self):
        """The cheap identity check must come first, not after the big fetch."""
        text = workflow_text("update-sec-fundamentals.yml")
        self.assertLess(text.index("cli.py resolve"), text.index("cli.py ingest"))

    def test_every_step_that_reaches_the_sec_declares_the_user_agent(self):
        """A SEC step without the User-Agent gets blocked by the SEC, not by us."""
        import re
        text = workflow_text("update-sec-fundamentals.yml")
        blocks = re.split(r"\n      - name: ", text)
        for block in blocks:
            reaches_sec = any(cmd in block for cmd in
                              ("cli.py resolve", "cli.py ingest", "cli.py retry",
                               "cli.py update"))
            if reaches_sec:
                with self.subTest(step=block.split("\n")[0]):
                    self.assertIn("SEC_USER_AGENT", block)

    def test_the_live_workflow_declares_the_sec_user_agent(self):
        """SEC requires a declaring User-Agent; without it the run gets blocked."""
        text = workflow_text("update-sec-fundamentals.yml")
        self.assertIn("SEC_USER_AGENT", text)
        self.assertIn("@", text.split("SEC_USER_AGENT:")[1].split("\n")[0])

    def test_the_live_workflow_checks_that_every_company_arrived(self):
        """A partial ingest must fail the run, not quietly produce partial data."""
        text = workflow_text("update-sec-fundamentals.yml")
        self.assertIn("Verify every configured company was ingested", text)
        self.assertIn("::error::", text)

    def test_no_workflow_commits_the_regenerable_layers(self):
        text = workflow_text("update-sec-fundamentals.yml")
        for forbidden in ("quant/data/sec/raw", "quant/data/sec/facts"):
            self.assertIn(forbidden, text)


class WorkflowSyntaxTests(unittest.TestCase):
    def test_all_workflows_are_valid_yaml(self):
        try:
            import yaml
        except ImportError:
            self.skipTest("pyyaml not installed")
        for path in sorted(WORKFLOWS.glob("*.yml")):
            with self.subTest(workflow=path.name):
                self.assertIsInstance(yaml.safe_load(path.read_text(encoding="utf-8")), dict)

    def test_the_embedded_python_heredocs_compile(self):
        """A syntax error inside a heredoc only shows up at runtime otherwise."""
        pattern = re.compile(r"python3 - <<'PY'\n(.*?)\n\s*PY\n", re.S)
        found = 0
        for name in SEC_WORKFLOWS:
            for block in pattern.findall(workflow_text(name)):
                dedented = "\n".join(line[10:] if line.startswith(" " * 10) else line.lstrip()
                                     for line in block.split("\n"))
                found += 1
                with self.subTest(workflow=name):
                    compile(dedented, f"<{name}>", "exec")
        self.assertGreater(found, 0, "no embedded python blocks found to check")


class GeneratedArtifactTests(unittest.TestCase):
    """Every artifact this pipeline writes must say what produced it.

    The CI step that checks this had never run before the first pull request —
    it triggers on `pull_request`, and this branch had none. Its first run
    failed, and for the wrong reason: it globbed `quant/data/*.json` and
    asserted the SEC convention over eight files from earlier phases that use
    `asOf` / `methodologyVersion` instead. Narrowing it to this pipeline's own
    output then surfaced two artifacts of ours that genuinely carried no version
    stamp.

    A CI check that only ever runs in CI is a check nobody can run before
    pushing, so the rule lives here too.
    """

    SNAKE = ("schema_version", "generated_at_utc")   # below the boundary
    CAMEL = ("schema", "generatedAtUtc")             # canonical, per schema.js

    @classmethod
    def paths(cls):
        root = ROOT / "quant" / "data" / "sec"
        return sorted(root.glob("*.json")) + sorted(root.glob("*/*.json"))

    def test_generated_artifacts_exist(self):
        self.assertTrue(self.paths(), "no generated SEC artifacts to check")

    def test_every_artifact_is_stamped_and_versioned(self):
        for path in self.paths():
            with self.subTest(path=path.name):
                payload = json.loads(path.read_text(encoding="utf-8"))
                self.assertIsInstance(payload, dict)
                self.assertTrue(
                    any(key in payload for key in self.SNAKE + self.CAMEL),
                    f"{path.name} carries neither {self.SNAKE} nor {self.CAMEL}")
                self.assertIn("versions", payload,
                              f"{path.name} does not say which code produced it")

    def test_the_check_does_not_reach_into_earlier_phases(self):
        """quant/data/*.json follows its own convention and is not ours to police."""
        for path in self.paths():
            self.assertIn("data/sec/", path.as_posix())


class DataBudgetTests(unittest.TestCase):
    """What this pipeline commits stays small enough to review.

    The CI budget used to measure all of quant/data, where more than half
    belongs to earlier phases and to Phase 4A market data. It failed on growth
    this workflow neither caused nor controls -- the third check in a row that
    policed something outside its own scope. It now measures quant/data/sec.

    The limit is 8MB against a measured 5.9MB: room for the five validation
    companies to grow a little, tight enough that a committed raw payload or
    factbook trips it at once.
    """

    BUDGET_KB = 8192
    MAX_FILE_BYTES = 2 * 1024 * 1024
    # The consumer fundamentals (one compact bundle per company of the product
    # universe, ~5 000 files of 15-25 KB, refreshed weekly by
    # sec-consumer-fundamentals.yml) are a deliberate exception with their own
    # budget: they are the fundamental layer of the public site, not review
    # material. Whether they stay in the repository or move to an object store
    # is an owner decision recorded in docs/VU_DISCOVER_V3_NETFLIX_BUILD.md.
    # 07.12.2026 (Steuerung): 160 -> 192 MB. quant/data/sec/consumer wuchs von 134 380 KB (4fefd91) auf 170 429 KB (c652da7):
    # alle 5 168 Dateien sind geaendert, keine neu; Grund ist der gewollte Ausbau aus #2704 (neue Jahresreihen Liquiditaet,
    # Piotroski, Altman und Branchenposten). Grenze angehoben statt gekuerzt; die Objektspeicher-Frage bleibt Owner-Entscheidung.
    CONSUMER_BUDGET_KB = 192 * 1024
    CONSUMER_DIR = "consumer"
    # Die historische SIC-Basis (sec-sic-history.yml, docs/HISTORICAL_SIC_PIT_REPORT.md) ist die zweite
    # bewusste Ausnahme: ~17 000 Emittenten, 1 000 gzip-Shards, nicht ausgeliefert (repositoryOnly,
    # build-release.mjs nimmt sie nicht mit). Eigenes Budget, gemessen 20.10.2026; der Rohspeicher
    # (FSDS sub.txt, Header) bleibt lokal und faellt unter test_raw_payloads_and_factbooks_are_not_committed.
    SIC_HISTORY_BUDGET_KB = 12 * 1024
    SIC_HISTORY_DIR = "sic-history"
    # Die Jahre vor dem Fenster der Consumer-Bundles (sec-consumer-fundamentals.yml, nur fuer
    # Fundamental „Max“, docs/FUNDAMENTAL_HISTORY_DEPTH.md) sind die dritte Ausnahme: nicht
    # ausgeliefert (build-history.mjs liest sie beim Release-Bau), 64 gzip-Scherben. Gemessen
    # 26.10.2026: 2.444 Emittenten, 1,7 MB (als Einzeldateien je CIK waren es 19,3 MB). Jedes
    # Jahr wandert ein Geschaeftsjahr aus dem Fenster hierher; 3 MB reichen fuer mehrere Jahre,
    # und eine Rueckkehr zu Einzeldateien je CIK faellt sofort auf.
    CONSUMER_HISTORY_BUDGET_KB = 3 * 1024
    CONSUMER_HISTORY_DIR = "consumer-history"

    @classmethod
    def files(cls):
        root = ROOT / "quant" / "data" / "sec"
        return [p for p in root.rglob("*")
                if p.is_file() and cls.CONSUMER_DIR not in p.relative_to(root).parts
                and cls.SIC_HISTORY_DIR not in p.relative_to(root).parts
                and cls.CONSUMER_HISTORY_DIR not in p.relative_to(root).parts]

    @classmethod
    def consumer_files(cls):
        return [p for p in (ROOT / "quant" / "data" / "sec" / cls.CONSUMER_DIR).rglob("*")
                if p.is_file()]

    def test_the_consumer_bundles_stay_within_their_own_budget(self):
        files = self.consumer_files()
        if not files:
            self.skipTest("no consumer bundles committed")
        total = sum(p.stat().st_size for p in files) // 1024
        self.assertLessEqual(total, self.CONSUMER_BUDGET_KB,
                             f"quant/data/sec/consumer is {total}KB, over the {self.CONSUMER_BUDGET_KB}KB budget")
        for path in files:
            self.assertLessEqual(path.stat().st_size, self.MAX_FILE_BYTES, f"{path.name} is too large")

    def test_the_sic_history_stays_within_its_own_budget(self):
        root = ROOT / "quant" / "data" / "sec" / self.SIC_HISTORY_DIR
        files = [p for p in root.rglob("*") if p.is_file()]
        if not files:
            self.skipTest("no sic history committed")
        total = sum(p.stat().st_size for p in files) // 1024
        self.assertLessEqual(total, self.SIC_HISTORY_BUDGET_KB,
                             f"quant/data/sec/sic-history is {total}KB, over the {self.SIC_HISTORY_BUDGET_KB}KB budget")
        for path in files:
            self.assertLessEqual(path.stat().st_size, self.MAX_FILE_BYTES, f"{path.name} is too large")

    def test_the_consumer_history_stays_within_its_own_budget(self):
        root = ROOT / "quant" / "data" / "sec" / self.CONSUMER_HISTORY_DIR
        files = [p for p in root.rglob("*") if p.is_file()]
        if not files:
            self.skipTest("no consumer history committed")
        total = sum(p.stat().st_size for p in files) // 1024
        self.assertLessEqual(total, self.CONSUMER_HISTORY_BUDGET_KB,
                             f"quant/data/sec/consumer-history is {total}KB, over the {self.CONSUMER_HISTORY_BUDGET_KB}KB budget")
        for path in files:
            self.assertLessEqual(path.stat().st_size, self.MAX_FILE_BYTES, f"{path.name} is too large")

    def test_no_single_artifact_is_too_large_to_review(self):
        for path in self.files():
            with self.subTest(path=path.name):
                self.assertLessEqual(path.stat().st_size, self.MAX_FILE_BYTES,
                                     f"{path.name} is too large for a diff")

    def test_the_committed_footprint_is_within_budget(self):
        total = sum(p.stat().st_size for p in self.files()) // 1024
        self.assertLessEqual(
            total, self.BUDGET_KB,
            f"quant/data/sec is {total}KB, over the {self.BUDGET_KB}KB budget")

    def test_the_budget_matches_the_workflow(self):
        """One number, in two places, must not drift apart."""
        text = workflow_text("sec-fundamentals-ci.yml")
        self.assertIn(str(self.BUDGET_KB), text)
        self.assertIn("quant/data/sec", text)

    def test_raw_payloads_and_factbooks_are_not_committed(self):
        import subprocess
        for forbidden in ("quant/data/sec/raw", "quant/data/sec/facts",
                          ".sec-cache", ".quant-state"):
            with self.subTest(path=forbidden):
                result = subprocess.run(
                    ["git", "ls-files", "--error-unmatch", forbidden],
                    cwd=ROOT, capture_output=True)
                self.assertNotEqual(result.returncode, 0,
                                    f"{forbidden} is tracked but must stay local")


class CompanyAgnosticTests(unittest.TestCase):
    """The pipeline may not branch on a specific company — checked on CODE.

    The CI guard for this used to be a `grep -rn` over scripts/quant/sec/. It
    matched comments and __pycache__ binaries alongside code, and the first
    pull request turned it red on lines like "NVDA's 10-Ks for the years ending
    January 2011 to January 2014 tag `fy` one year low" — which is the evidence
    for a fix, not a hack.

    The rule now lives in scripts/quant/check_company_agnostic.py, so CI and
    this test run the same implementation and it can be run before pushing.
    """

    @classmethod
    def setUpClass(cls):
        from quant import check_company_agnostic
        cls.checker = check_company_agnostic

    def test_the_shipped_pipeline_is_company_agnostic(self):
        findings = self.checker.scan()
        self.assertEqual(findings, [], f"company-specific code: {findings}")

    HACKS = (
        'def f(ticker):\n    if ticker == "NVDA":\n        return 1\n',
        'CIK = "0001045810"\n',
        'apple_hack = {"Apple": 1}\n',
        'CIKS = {"0000034088": 2}\n',
        # An underscore is a word character, so `\bNVDA\b` does NOT match this
        # — and a company-specific constant is exactly this shape. The first
        # version of the guard let it through.
        'NVDA_FUDGE = 1.0\n',
        'x = XOM_SCALE\n',
    )

    def test_every_shape_of_company_specific_code_is_caught(self):
        for source in self.HACKS:
            with self.subTest(source=source.strip()):
                path = self._tmp(source)
                code = self.checker.executable_source(path)
                hit = any(pattern.search(code)
                          for pattern, _ in self.checker.PATTERNS)
                self.assertTrue(hit, f"not caught: {source.strip()}")

    def test_a_company_named_in_a_comment_is_not_code(self):
        source = '# NVDA and Apple and Exxon, CIK 0001045810, measured 2026-09-08\nx = 1\n'
        code = self.checker.executable_source(self._tmp(source))
        for token in ("NVDA", "Apple", "Exxon", "0001045810"):
            self.assertNotIn(token, code)

    def test_a_company_named_in_a_docstring_is_not_code(self):
        source = '"""NVDA tags fy one year low for 2011-2014."""\nx = 1\n'
        self.assertNotIn("NVDA", self.checker.executable_source(self._tmp(source)))

    def test_pycache_is_not_scanned(self):
        import pathlib
        base = pathlib.Path(self.checker.ROOT) / "scripts/quant/sec"
        scanned = [p for p in base.rglob("*.py") if "__pycache__" not in p.parts]
        self.assertTrue(scanned)
        self.assertFalse(any("__pycache__" in p.parts for p in scanned))

    def _tmp(self, source):
        import tempfile, pathlib
        directory = tempfile.mkdtemp()
        self.addCleanup(__import__("shutil").rmtree, directory)
        path = pathlib.Path(directory) / "probe.py"
        path.write_text(source, encoding="utf-8")
        return path


if __name__ == "__main__":
    unittest.main()


class BackfillOrderTests(unittest.TestCase):
    """Was teuer erkauft ist, wird committet, bevor etwas Optionales laeuft.

    Lauf 34712221410 hat 5.406 Emittenten ingestiert und die Coverage
    sauber gemessen - und das Ergebnis verloren. Der Schritt danach
    frischt nur den fuenfteiligen Validierungssatz auf; er hat den Runner
    umgebracht, und Commit und Bilanz standen dahinter. Ein OOM-Kill ist
    nicht abfangbar: `|| true` greift nicht, `continue-on-error` auch
    nicht. Die einzige Verteidigung ist die Reihenfolge.
    """

    BACKFILL = "sec-fundamentals-universe.yml"

    def setUp(self):
        self.text = workflow_text(self.BACKFILL)

    def test_die_messung_wird_vor_der_auffrischung_committet(self):
        self.assertLess(
            self.text.index("name: Messung committen"),
            self.text.index("name: Bestehende Produktartefakte auffrischen"),
            "Der Commit der Messung steht hinter einem optionalen Schritt - "
            "genau die Reihenfolge, die Lauf 34712221410 das Ergebnis gekostet hat.")

    def test_der_zwischenspeicher_wird_immer_gesichert(self):
        block = self.text.split("name: SEC-Zwischenspeicher sichern")[1]
        self.assertIn("if: always()", block.split("- name:")[0])

    def test_die_bilanz_laeuft_auch_nach_einem_fehlschlag(self):
        block = self.text.split("name: Bilanz")[1]
        self.assertIn("if: always()", block.split("\n          run:")[0])

    def test_die_auffrischung_verdeckt_keine_fehler_mehr(self):
        """`|| true` hat einen NameError verdeckt: export und canonical
        schrieben nichts, und der Schritt meldete Erfolg."""
        block = self.text.split("name: Bestehende Produktartefakte auffrischen")[1]
        # Nur der ausgefuehrte Teil zaehlt; im Kommentar darueber steht
        # `|| true` als Beschreibung des Befunds.
        rumpf = block.split("- name:")[0].split("run: |")[1]
        self.assertNotIn("|| true", rumpf)
        self.assertIn("::error::", rumpf)

    def test_die_auffrischung_ist_auf_den_validierungssatz_begrenzt(self):
        block = self.text.split("name: Bestehende Produktartefakte auffrischen")[1]
        block = block.split("- name:")[0]
        for befehl in ("coverage", "export", "canonical"):
            self.assertIn(befehl, block)
        self.assertIn("--universe quant/config/sec-universe.json", block)

    def test_jedes_aufgerufene_shellskript_existiert(self):
        for script in set(re.findall(r"bash\s+(scripts/[\w./-]+\.sh)", self.text)):
            with self.subTest(script=script):
                self.assertTrue((ROOT / script).exists(), f"{script} fehlt")


def workflow_steps(name):
    """Die Schritte einer Workflow-Datei als (name, block) - ohne PyYAML.

    Diese Suite laeuft absichtlich ohne Abhaengigkeiten: `cli.py test` wird
    auf dem Runner ohne pip install ausgefuehrt. Ein frueherer Anlauf dieser
    Tests importierte yaml, war lokal gruen und riss den Datenlauf auf CI
    mit ModuleNotFoundError ab - genau die Sorte Fehler, die diese Datei
    verhindern soll.

    Geprueft wird deshalb der Text, aber strukturiert: ein Schritt beginnt
    bei `- name:` auf Schritt-Ebene und reicht bis zum naechsten. Findet der
    Zerleger keine plausible Zahl an Schritten, schlaegt der Test fehl,
    statt stillschweigend nichts zu pruefen.
    """
    text = workflow_text(name)
    starts = [m.start() for m in re.finditer(r"^      - (?:name|uses):", text, re.M)]
    steps = []
    for index, begin in enumerate(starts):
        stop = starts[index + 1] if index + 1 < len(starts) else len(text)
        block = text[begin:stop]
        label = re.match(r"^      - name:\s*(.+)$", block, re.M)
        steps.append(((label.group(1).strip() if label else "(uses)"), block))
    return steps


def logical_lines(block):
    """Zeilenfortsetzungen zusammengezogen. Der defekte Stand verteilte
    `git add` und seinen Pfad ueber ein `\\` auf zwei physische Zeilen; eine
    zeilenweise Pruefung haette genau den Fall uebersehen."""
    return block.replace("\\\n", " ").splitlines()


class BulkArchiveHandoffTests(unittest.TestCase):
    """Ein Schritt, der das Sammelarchiv LIEST, braucht einen vor ihm, der es SCHREIBT.

    Wieder ein echter Defekt, und ein teurer: der Consumer-Schritt streamte
    companyfacts.zip und legte nichts ab, waehrend der Konzept-Zensus danach
    genau diese Datei oeffnen wollte. Er lief auf FileNotFoundError auf,
    `continue-on-error` meldete ihn trotzdem als success, und der folgende
    `git add` auf die nie geschriebene Datei brach mit exit 128 ab - und nahm
    zwanzig Minuten fertig gerechneter Fundamentaldaten mit, die deshalb nie
    committet wurden. Das Owner-Gate wartete anschliessend auf eine Messung,
    die es nie geben konnte.

    Kein Test haette das gefangen, weil beide Schritte fuer sich korrekt sind.
    Falsch ist nur ihre Reihenfolge, und die steht in der YAML-Datei.
    """

    ARCHIVE = "bulk/companyfacts.zip"
    CONSUMER = "sec-consumer-fundamentals.yml"

    def test_the_step_splitter_still_understands_the_file(self):
        steps = workflow_steps(self.CONSUMER)
        self.assertGreater(len(steps), 10, "der Zerleger findet die Schritte nicht mehr")
        self.assertTrue(any("Zensus" in name for name, _ in steps))

    def test_every_reader_of_the_bulk_archive_has_a_writer_before_it(self):
        seen_a_reader = False
        for path in sorted(WORKFLOWS.glob("*.yml")):
            written = False
            for name, block in workflow_steps(path.name):
                if self.ARCHIVE not in block:
                    continue
                # download_to legt die Datei an; alles andere liest sie.
                if "download_to" in block:
                    written = True
                    continue
                seen_a_reader = True
                self.assertTrue(
                    written,
                    f"{path.name} step '{name}' liest {self.ARCHIVE}, "
                    f"aber kein Schritt davor schreibt es")
        self.assertTrue(seen_a_reader, "kein Leser gefunden - die Pruefung greift ins Leere")

    def test_the_census_does_not_hide_its_own_failure(self):
        """`continue-on-error` auf einem Messschritt verbirgt genau den Fall,
        fuer den man ihn liest: dass die Messung nicht stattgefunden hat."""
        checked = False
        for name, block in workflow_steps(self.CONSUMER):
            if "concept-census" not in block:
                continue
            checked = True
            self.assertNotIn("continue-on-error: true", block,
                             f"'{name}' meldet ein Scheitern als Erfolg")
        self.assertTrue(checked, "der Zensus-Schritt wurde nicht gefunden")

    def test_the_commit_step_never_adds_a_path_that_may_not_exist(self):
        """Ein optionales Artefakt gehoert hinter eine Existenzpruefung.
        `git add` bricht sonst mit exit 128 ab und reisst den Lauf mit."""
        checked = False
        for name, block in workflow_steps(self.CONSUMER):
            if "git add" not in block:
                continue
            for line in logical_lines(block):
                if "concept-census.json" in line and "git add" in line:
                    checked = True
                    self.assertIn("-s quant/data/sec/concept-census.json", line,
                                  f"'{name}' fuegt den Zensus ungeprueft zum Commit hinzu")
        self.assertTrue(checked, "kein git-add des Zensus gefunden - die Pruefung greift ins Leere")


class ConsumerArchiveArgumentTests(unittest.TestCase):
    """Die Argumente, die ein Workflow uebergibt, muessen der Parser kennen."""

    def test_the_consumer_command_accepts_the_archive_it_is_given(self):
        from quant.cli import build_parser
        parser = build_parser()
        parsed = parser.parse_args(["consumer", "--archive", "/tmp/companyfacts.zip"])
        self.assertEqual(parsed.archive, "/tmp/companyfacts.zip")
        census = parser.parse_args(["concept-census", "--archive", "/tmp/companyfacts.zip"])
        self.assertEqual(census.archive, "/tmp/companyfacts.zip")
