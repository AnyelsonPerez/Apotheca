"""Lightweight CIMA mock server for E2E testing.

Serves canned responses that match the AEMPS CIMA REST API format so the
backend can exercise its CIMA integration code without hitting the real
external service.

Endpoints:
  GET /medicamentos?nombre=<term>           — search by name
  GET /medicamentos?pactivos=<term>         — search by active ingredient
  GET /medicamento?nregistro=<nregistro>   — get medication detail

Run inside the Docker test stack on port 9099.
"""
import json
import urllib.parse
from http.server import HTTPServer, BaseHTTPRequestHandler


MOCK_MEDICATIONS = [
    {
        "nregistro": "789012",
        "nombre": "Ibuprofeno 400mg",
        "pactivos": "Ibuprofeno",
        "labtitular": "Lab C",
        "dosis": "400 mg",
        "cpresc": "Sin Receta",
        "receta": False,
        "comerc": True,
        "formaFarmaceuticaSimplificada": {"nombre": "Comprimido"},
    },
    {
        "nregistro": "789013",
        "nombre": "Paracetamol 500mg",
        "pactivos": "Paracetamol",
        "labtitular": "Lab D",
        "dosis": "500 mg",
        "cpresc": "Sin Receta",
        "receta": False,
        "comerc": True,
        "formaFarmaceuticaSimplificada": {"nombre": "Comprimido"},
    },
]


def search_medicamentos(query: str | None, field: str = "nombre") -> list[dict]:
    """Return medications whose `field` contains `query` (case-insensitive)."""
    if not query:
        return MOCK_MEDICATIONS
    q = query.lower()
    return [m for m in MOCK_MEDICATIONS if q in m.get(field, "").lower()]


class CimaMockHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)

        if parsed.path == "/medicamentos":
            nombre = params.get("nombre", [None])[0]
            pactivos = params.get("pactivos", [None])[0]

            if nombre:
                resultados = search_medicamentos(nombre, "nombre")
            elif pactivos:
                resultados = search_medicamentos(pactivos, "pactivos")
            else:
                resultados = MOCK_MEDICATIONS

            response = {
                "resultados": resultados,
                "totalResultados": len(resultados),
                "pagina": int(params.get("pagina", [1])[0]),
                "tamPagina": int(params.get("tamanioPagina", [25])[0]),
            }
            self._send_json(200, response)

        elif parsed.path == "/medicamento":
            nregistro = params.get("nregistro", [None])[0]
            med = next(
                (m for m in MOCK_MEDICATIONS if m["nregistro"] == nregistro),
                None,
            )
            if med:
                self._send_json(200, med)
            else:
                self._send_json(404, {"error": "No data"})

        else:
            self._send_json(404, {"error": "Not found"})

    def _send_json(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args) -> None:
        pass


if __name__ == "__main__":
    port = int(__import__("os").environ.get("CIMA_MOCK_PORT", "9099"))
    server = HTTPServer(("0.0.0.0", port), CimaMockHandler)
    print(f"CIMA mock server listening on :{port}")
    server.serve_forever()
