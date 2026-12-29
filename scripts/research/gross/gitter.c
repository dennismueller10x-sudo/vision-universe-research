/* Grosssuche Berichte, Teil 3: rechnet jede Kombination aus bis zu vier Bedingungen auf den Lernjahren durch (Forschung).
   Aufruf: gitter <eingabe> <ausgabe> <teil> <teile> <tiefe> <mindestzeilen> <behalten> <faeden>
   Eingabe: int32 C, W, H, E; int32 gruppe[C]; double mitte[H], streu[H]; u64 bed[C][W]; u64 gueltig[H][W]; u64 ebene[H][E][W].
   Wert einer Zeile = Summe 2^e * ebene[e]. Kennzahl z = (Summe - n*mitte) / (streu*wurzel(n)). Ausgabe je Ziel und Tiefe die besten. */
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <pthread.h>
typedef uint64_t u64;
typedef struct { float z; int32_t n; int16_t c[4]; } Fund;
static int32_t C, W, H, E, *gr, teil, teile, tiefe, behalten; static long minN; static double *mu, *sd; static u64 *bed, *gue, *ebe;
typedef struct { Fund *h; int n; } Haufen;
static void rein(Haufen *q, Fund f) {
  if (q->n < behalten) { int i = q->n++; while (i && q->h[(i - 1) / 2].z > f.z) { q->h[i] = q->h[(i - 1) / 2]; i = (i - 1) / 2; } q->h[i] = f; return; }
  if (f.z <= q->h[0].z) return;
  int i = 0; for (;;) { int k = 2 * i + 1; if (k >= q->n) break; if (k + 1 < q->n && q->h[k + 1].z < q->h[k].z) k++; if (q->h[k].z >= f.z) break; q->h[i] = q->h[k]; i = k; } q->h[i] = f;
}
static int naechste = 0; static pthread_mutex_t mx = PTHREAD_MUTEX_INITIALIZER; static long geprueft = 0;
typedef struct { Haufen *q; long k; } Arbeit;
/* Prueft Schnitt aus a und b fuer alle Ziele; gibt die Zeilenzahl zurueck. */
static inline long pruefe(const u64 *a, const u64 *b, u64 *aus, Arbeit *w, int d, const int16_t *c) {
  long n0 = 0; for (int i = 0; i < W; i++) { u64 x = a[i] & b[i]; aus[i] = x; n0 += __builtin_popcountll(x); }
  if (n0 < minN) return 0;
  for (int h = 0; h < H; h++) {
    const u64 *g = gue + (size_t)h * W; long n = 0; for (int i = 0; i < W; i++) n += __builtin_popcountll(aus[i] & g[i]);
    if (n < minN) continue;
    double s = 0; for (int e = 0; e < E; e++) { const u64 *p = ebe + ((size_t)h * E + e) * W; long k = 0; for (int i = 0; i < W; i++) k += __builtin_popcountll(aus[i] & p[i]); s += (double)k * (1 << e); }
    Fund f = { (float)((s - n * mu[h]) / (sd[h] * sqrt((double)n))), (int32_t)n, { -1, -1, -1, -1 } }; for (int i = 0; i < d; i++) f.c[i] = c[i];
    w->k++; rein(&w->q[h * 4 + d - 1], f);
  }
  return n0;
}
static void *lauf(void *arg) {
  Arbeit *w = arg; u64 *b2 = aligned_alloc(64, (W * 8 + 63) / 64 * 64), *b3 = aligned_alloc(64, (W * 8 + 63) / 64 * 64), *b4 = aligned_alloc(64, (W * 8 + 63) / 64 * 64); u64 *eins = malloc(W * 8); memset(eins, 255, W * 8); u64 *b1 = aligned_alloc(64, (W * 8 + 63) / 64 * 64);
  for (;;) {
    pthread_mutex_lock(&mx); int p = naechste++; pthread_mutex_unlock(&mx);
    int a = -1, b = -1, k = p; for (a = 0; a < C; a++) { if (k < C - a) { b = a + k; break; } k -= C - a; } /* b == a: Einzelbedingung */
    if (a >= C) break;
    if (p % teile != teil) continue;
    const u64 *A = bed + (size_t)a * W; int16_t c[4] = { a, b, 0, 0 };
    if (b == a) { pruefe(A, eins, b1, w, 1, c); continue; }
    if (tiefe < 2 || gr[a] == gr[b] || !pruefe(A, bed + (size_t)b * W, b2, w, 2, c)) continue;
    if (tiefe < 3) continue;
    for (int x = b + 1; x < C; x++) {
      if (gr[x] == gr[a] || gr[x] == gr[b]) continue; c[2] = x;
      if (!pruefe(b2, bed + (size_t)x * W, b3, w, 3, c) || tiefe < 4) continue;
      for (int y = x + 1; y < C; y++) { if (gr[y] == gr[a] || gr[y] == gr[b] || gr[y] == gr[x]) continue; c[3] = y; pruefe(b3, bed + (size_t)y * W, b4, w, 4, c); }
    }
  }
  return NULL;
}
static void lies(FILE *f, void *p, size_t n) { if (fread(p, 1, n, f) != n) { fprintf(stderr, "Eingabe zu kurz\n"); exit(2); } }
int main(int ac, char **av) {
  if (ac != 9) return 2;
  FILE *f = fopen(av[1], "rb"); if (!f) return 2; int32_t k[4]; lies(f, k, 16); C = k[0]; W = k[1]; H = k[2]; E = k[3];
  teil = atoi(av[3]); teile = atoi(av[4]); tiefe = atoi(av[5]); minN = atol(av[6]); behalten = atoi(av[7]); int T = atoi(av[8]);
  gr = malloc(C * 4); lies(f, gr, C * 4); mu = malloc(H * 8); lies(f, mu, H * 8); sd = malloc(H * 8); lies(f, sd, H * 8);
  bed = malloc((size_t)C * W * 8); lies(f, bed, (size_t)C * W * 8); gue = malloc((size_t)H * W * 8); lies(f, gue, (size_t)H * W * 8); ebe = malloc((size_t)H * E * W * 8); lies(f, ebe, (size_t)H * E * W * 8); fclose(f);
  pthread_t *t = malloc(T * sizeof *t); Arbeit *w = calloc(T, sizeof *w);
  for (int i = 0; i < T; i++) { w[i].q = calloc(H * 4, sizeof(Haufen)); for (int j = 0; j < H * 4; j++) w[i].q[j].h = malloc(behalten * sizeof(Fund)); pthread_create(&t[i], NULL, lauf, &w[i]); }
  for (int i = 0; i < T; i++) { pthread_join(t[i], NULL); geprueft += w[i].k; }
  for (int j = 0; j < H * 4; j++) for (int i = 1; i < T; i++) for (int x = 0; x < w[i].q[j].n; x++) rein(&w[0].q[j], w[i].q[j].h[x]);
  f = fopen(av[2], "wb"); int64_t g = geprueft; fwrite(&g, 8, 1, f); for (int j = 0; j < H * 4; j++) { int32_t n = w[0].q[j].n; fwrite(&n, 4, 1, f); fwrite(w[0].q[j].h, sizeof(Fund), n, f); } fclose(f);
  printf("{\"geprueft\":%ld}\n", geprueft); return 0;
}
