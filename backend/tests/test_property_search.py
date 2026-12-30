from copy import deepcopy
from types import SimpleNamespace

import pytest

from routers import properties


class FakeCursor:
    def __init__(self, documents):
        self.documents = documents

    async def to_list(self, length=None):
        documents = deepcopy(self.documents)
        return documents if length is None else documents[:length]


class FakeCollection:
    def __init__(self, documents):
        self.documents = documents

    def find(self, _query=None, _projection=None):
        return FakeCursor(self.documents)


@pytest.mark.asyncio
async def test_search_uses_room_prices_amenities_occupancy_and_pagination(monkeypatch):
    property_docs = [
        {"id": "p1", "name": "Blue House", "type": "hostel", "city": "Pune", "amenities": [], "rating": 4.7, "status": "active"},
        {"id": "p2", "name": "Orange House", "type": "pg", "city": "Pune", "amenities": ["Wi-Fi"], "rating": 4.5, "status": "active"},
        {"id": "p3", "name": "Single Rooms", "type": "hostel", "city": "Pune", "amenities": ["Wi-Fi"], "rating": 4.9, "status": "active"},
    ]
    room_docs = [
        {"id": "room1", "property_id": "p1", "rent_amount": 6000, "room_type": "double", "beds_total": 4, "beds_occupied": 1, "amenities": ["Wi-Fi"]},
        {"id": "room2", "property_id": "p2", "rent_amount": 7000, "room_type": "double", "beds_total": 3, "beds_occupied": 1, "amenities": []},
        {"id": "room3", "property_id": "p3", "rent_amount": 5500, "room_type": "single", "beds_total": 2, "beds_occupied": 0, "amenities": []},
    ]
    monkeypatch.setattr(properties, "db", SimpleNamespace(
        properties=FakeCollection(property_docs),
        rooms=FakeCollection(room_docs),
        bookings=FakeCollection([]),
        users=FakeCollection([]),
    ))

    result = await properties.search_properties(
        min_price=5000,
        max_price=None,
        amenities=["wi-fi"],
        occupancy_type="double",
        min_rating=None,
        sort="price-low",
        offset=1,
        limit=1,
    )

    assert result["total"] == 2
    assert [item["id"] for item in result["items"]] == ["p2"]
    assert result["items"][0]["price_from"] == 7000
    assert result["items"][0]["beds_available"] == 2
    assert result["items"][0]["occupancy_types"] == ["double"]


@pytest.mark.asyncio
async def test_property_search_facets_come_from_live_listing_and_room_data(monkeypatch):
    property_docs = [
        {"id": "p1", "city": "Pune", "amenities": ["Wi-Fi"], "status": "active"},
        {"id": "p2", "city": "Delhi", "amenities": ["Food"], "status": "active"},
    ]
    room_docs = [
        {"id": "room1", "property_id": "p1", "rent_amount": 6000, "room_type": "double", "beds_total": 2, "beds_occupied": 0, "amenities": ["AC"]},
        {"id": "room2", "property_id": "p2", "rent_amount": 5000, "room_type": "single", "beds_total": 1, "beds_occupied": 0, "amenities": []},
    ]
    monkeypatch.setattr(properties, "db", SimpleNamespace(
        properties=FakeCollection(property_docs),
        rooms=FakeCollection(room_docs),
        bookings=FakeCollection([]),
        users=FakeCollection([]),
    ))

    result = await properties.property_search_facets()

    assert result == {
        "cities": ["Delhi", "Pune"],
        "amenities": ["AC", "Food", "Wi-Fi"],
        "occupancy_types": ["double", "single"],
    }
