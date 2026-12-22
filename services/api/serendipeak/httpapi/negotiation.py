from rest_framework.negotiation import BaseContentNegotiation


class JsonOnlyNegotiation(BaseContentNegotiation):
    # v1 answers JSON whatever the Accept header says; DRF would answer 406 instead.
    def select_renderer(self, request, renderers, format_suffix=None):
        renderer = renderers[0]

        return renderer, renderer.media_type

    def select_parser(self, request, parsers):
        return None


def accepts_gzip(accept_encoding: str) -> bool:
    for offer in accept_encoding.split(","):
        coding, *parameters = offer.split(";")
        if coding.strip().lower() == "gzip":
            return _quality(parameters) > 0

    return False


def _quality(parameters: list[str]) -> float:
    for parameter in parameters:
        name, _, value = parameter.partition("=")
        if name.strip().lower() == "q":
            try:
                return float(value)
            except ValueError:
                return 0

    return 1
