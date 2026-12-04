from fastapi.testclient import TestClient

from app.main import app


def test_ingreso_de_prueba_sin_autenticacion_normaliza_y_devuelve_datos() -> None:
    with TestClient(app) as client:
        respuesta = client.post(
            "/api/v1/aparato/prueba",
            json={"mac": "aa-bb-cc-dd-ee-ff", "datos": {"temperatura": 24.5}},
        )

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "recibido": True,
        "mac": "AA:BB:CC:DD:EE:FF",
        "datos": {"temperatura": 24.5},
    }


def test_ingreso_de_prueba_rechaza_mac_invalido() -> None:
    with TestClient(app) as client:
        respuesta = client.post(
            "/api/v1/aparato/prueba",
            json={"mac": "no-es-un-mac", "datos": {}},
        )

    assert respuesta.status_code == 422
