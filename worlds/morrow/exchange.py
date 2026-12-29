"""The exchange of Morrow Ports: one share, one order book. Prices are whole cents."""

from dataclasses import dataclass
from itertools import count


@dataclass
class Order:
    number: int
    who: str
    side: str
    price: int
    shares: int


@dataclass
class Trade:
    price: int
    shares: int
    buyer: str
    seller: str


class Book:
    """Resting orders are matched by price, then by age."""

    def __init__(self) -> None:
        self.numbers = count(1)
        self.resting: dict[str, list[Order]] = {"buy": [], "sell": []}

    def place(self, who: str, side: str, shares: int, price: int) -> list[Trade]:
        """Trades what can be traded at PRICE or better, and lets the rest wait in the book."""
        order = Order(next(self.numbers), who, side, price, shares)
        better = 1 if side == "buy" else -1
        trades = []
        for other in list(self.resting["sell" if side == "buy" else "buy"]):
            if not order.shares or (price - other.price) * better < 0:
                break
            traded = min(order.shares, other.shares)
            order.shares -= traded
            other.shares -= traded
            pair = (who, other.who) if side == "buy" else (other.who, who)
            trades.append(Trade(other.price, traded, *pair))
        for orders in self.resting.values():
            orders[:] = [one for one in orders if one.shares]
        if order.shares:
            mine = self.resting[side]
            mine.append(order)
            mine.sort(key=lambda one: (-one.price * better, one.number))
        return trades

    def cancel(self, who: str) -> None:
        for orders in self.resting.values():
            orders[:] = [one for one in orders if one.who != who]

    def depth(self, side: str, levels: int = 5) -> list[list[int]]:
        """The best prices of a side, each with the shares that wait there."""
        shares: dict[int, int] = {}
        for order in self.resting[side]:
            shares[order.price] = shares.get(order.price, 0) + order.shares
        return [[price, waiting] for price, waiting in shares.items()][:levels]
