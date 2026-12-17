"""Exporta o dataset de treino: metadados de todos os quadros + fotos reduzidas (640 px, já na horizontal).

Roda no GitHub Actions (que alcança o Lovable Cloud). Saída: dataset/quadros.csv, dataset/sessoes.json, dataset/fotos/*.jpg
"""
import csv
import io
import json
import os
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_KEY"]
H = {"apikey": KEY, "User-Agent": "Mozilla/5.0 (retigrafico-rocada dataset)", "Accept": "application/json"}
SAIDA = "dataset"
os.makedirs(f"{SAIDA}/fotos", exist_ok=True)


def pedir(url, headers=None, data=None, method=None):
    req = urllib.request.Request(url, headers={**H, **(headers or {})}, data=data, method=method)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def tabela(nome):
    linhas, de = [], 0
    while True:
        try:
            lote = json.loads(pedir(f"{URL}/rest/v1/{nome}?select=*&order=id", {"Range": f"{de}-{de + 999}"}))
        except urllib.error.HTTPError as e:
            sys.exit(f"{nome}: HTTP {e.code} {e.read()[:300]!r}")
        linhas += lote
        if len(lote) < 1000:
            return linhas
        de += 1000


sessoes = {s["id"]: s for s in tabela("sessoes")}
quadros = tabela("quadros")
print(len(sessoes), "sessões,", len(quadros), "quadros", flush=True)


def salvar(dados, destino):
    im = Image.open(io.BytesIO(dados)).convert("RGB")
    if im.height > im.width:  # fotos antigas gravadas em pé pelo bug do iPhone
        im = im.rotate(90, expand=True)
    im.thumbnail((640, 640))
    im.save(destino, quality=85)


def baixar(q):
    caminho = urllib.parse.quote(q["storage_path"])
    destino = f"{SAIDA}/fotos/{q['id']}.jpg"
    erros = []
    for url in (f"{URL}/storage/v1/object/authenticated/quadros/{caminho}",):
        try:
            salvar(pedir(url), destino)
            return True
        except Exception as e:  # noqa: BLE001
            erros.append(str(e))
    try:
        assinado = json.loads(pedir(f"{URL}/storage/v1/object/sign/quadros/{caminho}",
                                    {"Content-Type": "application/json"},
                                    json.dumps({"expiresIn": 600}).encode(), "POST"))
        salvar(pedir(URL + "/storage/v1" + assinado["signedURL"]), destino)
        return True
    except Exception as e:  # noqa: BLE001
        print("falhou", q["id"], erros, e, flush=True)
        return False


with ThreadPoolExecutor(8) as ex:
    ok = list(ex.map(baixar, quadros))
print(sum(ok), "fotos baixadas", flush=True)

campos = ["id", "sessao_id", "rodovia", "sentido", "lado", "capturado_em", "lat", "lon", "precisao_m",
          "velocidade_kmh", "distancia_m", "km_estimado", "nivel_operador", "moitas", "largura", "altura", "foto"]
with open(f"{SAIDA}/quadros.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, campos)
    w.writeheader()
    for q, baixou in zip(quadros, ok):
        s = sessoes.get(q["sessao_id"], {})
        w.writerow({**{k: q.get(k) for k in campos}, "rodovia": s.get("rodovia"), "sentido": s.get("sentido"),
                    "lado": s.get("lado"), "foto": f"fotos/{q['id']}.jpg" if baixou else ""})
with open(f"{SAIDA}/sessoes.json", "w", encoding="utf-8") as f:
    json.dump(list(sessoes.values()), f, ensure_ascii=False, indent=1)
if not any(ok):
    sys.exit("nenhuma foto baixada")
