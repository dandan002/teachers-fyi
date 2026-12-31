"""One module per place with individual pay records. Each has find, fetch, load and basis."""
from . import camb, chi, ga, nd, nj, nyc, ok, pa, wa, wi

ALL = {m.PLACE: m for m in (pa, wa, ok, nd, ga, wi, nj, nyc, chi, camb)}
# Methuen, MA (METH) is not here: the city lists no page to watch, so it is refreshed by hand.
