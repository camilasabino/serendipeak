import datetime
import gzip

import pytest

from serendipeak.httpapi.negotiation import accepts_gzip
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from tests.support.catalog import catalog_discovery, catalog_of, fixture_catalog_with_media

COMPRESSED_PATHS = ["/api/v1/mountains", "/api/v1/discoveries"]
UNCOMPRESSED_PATHS = [
    "/api/v1/mountains/aconcagua",
    "/api/v1/mountains/today",
    "/api/v1/mountains/random",
    "/api/v1/previews/mountain",
    "/api/v1/previews/mountain-translation",
    "/studio/login/",
]


@pytest.fixture
def catalog(db):
    mountains = fixture_catalog_with_media().mountains
    # Past days, so the archive is long enough to be worth compressing.
    past_days = [
        catalog_discovery(datetime.date(2020, 1, day), mountains[0]) for day in range(1, 6)
    ]
    DjangoCatalogStore().load(catalog_of(*mountains, discoveries=past_days))


def vary(response):
    return [member.strip().lower() for member in response.get("Vary", "").split(",")]


@pytest.mark.parametrize("path", COMPRESSED_PATHS)
@pytest.mark.parametrize("accept_encoding", ["gzip", "br, gzip, deflate", "gzip;q=0.5, br"])
def test_an_accepted_gzip_answer_decodes_to_the_identity_one(
    catalog, client, path, accept_encoding
):
    identity = client.get(path)
    response = client.get(path, headers={"Accept-Encoding": accept_encoding})

    assert response.status_code == 200
    assert response["Content-Encoding"] == "gzip"
    assert response["Content-Length"] == str(len(response.content))
    assert response["Content-Type"] == identity["Content-Type"]
    assert response["Cache-Control"] == identity["Cache-Control"]
    assert vary(response).count("accept-encoding") == 1
    assert "origin" in vary(response)
    assert gzip.decompress(response.content) == identity.content


@pytest.mark.parametrize("path", COMPRESSED_PATHS)
@pytest.mark.parametrize(
    "accept_encoding", [None, "identity", "br", "gzip;q=0", "br, gzip;q=0.0, deflate"]
)
def test_a_client_that_does_not_accept_gzip_gets_identity(catalog, client, path, accept_encoding):
    headers = {} if accept_encoding is None else {"Accept-Encoding": accept_encoding}

    response = client.get(path, headers=headers)

    assert response.status_code == 200
    assert not response.has_header("Content-Encoding")
    assert response.content.startswith(b"{")
    assert response["Cache-Control"] == "public, max-age=300"
    assert "accept-encoding" in vary(response)


@pytest.mark.parametrize("path", UNCOMPRESSED_PATHS)
def test_no_other_route_is_compressed(catalog, client, path):
    response = client.get(path, headers={"Accept-Encoding": "gzip"})

    assert not response.has_header("Content-Encoding")


@pytest.mark.parametrize(
    ("header", "accepted"),
    [
        ("gzip", True),
        ("GZip ; Q=1", True),
        ("deflate, gzip;q=0.001", True),
        ("", False),
        ("*", False),
        ("x-gzip-like", False),
        ("gzip;q=0", False),
        ("gzip;q=0.000, *;q=1", False),
        ("gzip;q=nonsense", False),
    ],
)
def test_gzip_is_accepted_only_when_offered_with_a_positive_quality(header, accepted):
    assert accepts_gzip(header) is accepted
