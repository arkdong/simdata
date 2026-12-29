"""The pages alone. `python3 -m simdata.view families` works right after `git clone`: it needs no other package."""

import argparse

from . import options, serve

parser = argparse.ArgumentParser("python3 -m simdata.view", description="Look at families in a browser.")
options(parser)
serve(**vars(parser.parse_args()))
