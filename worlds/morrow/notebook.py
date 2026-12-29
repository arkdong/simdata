"""A trader's notebook: a Python session that stays open for as long as the trader lives.

What is in it is whatever the trader thought of: figures, functions, a loop that is half done.
Nobody can write a way to save that before it is there, and none is needed. A copy of the
machine has the session as it was. A world that is run again from its beginning runs the same
cells again, so a cell must come to the same thing each time.
"""

import ast
import contextlib
import io
import itertools
import re
import sys

MOST_LINES = 1_000_000
MOST_SHOWN = 4_000


class Notebook:
    def __init__(self, **names: object):
        self.names = names

    def run(self, code: str) -> str:
        """Runs a cell, and gives back what it printed and what its lines came to."""
        lines = itertools.count()

        def count(*_: object) -> object:
            if next(lines) > MOST_LINES:
                raise TimeoutError(f"stopped after {MOST_LINES:,} lines")
            return count

        shown = io.StringIO()
        with contextlib.redirect_stdout(shown):
            # A cell without an end is stopped by its lines. By the clock it would stop elsewhere each time.
            sys.settrace(count)
            try:
                for statement in ast.parse(code, "cell").body:
                    exec(compile(ast.Interactive([statement]), "cell", "single"), self.names)
            except BaseException as error:
                print(f"{type(error).__name__}: {error}")
            finally:
                sys.settrace(None)
        # An address in memory is another one in every process.
        return re.sub(r"\b0x[0-9a-f]+", "0x...", shown.getvalue())[:MOST_SHOWN]
