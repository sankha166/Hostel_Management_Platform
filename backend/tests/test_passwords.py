import pytest

from lib.passwords import hash_password, validate_password, verify_password


def test_password_hash_verifies_without_storing_plaintext():
    password = "safe-example-password"
    password_hash = hash_password(password)

    assert password_hash != password
    assert verify_password(password, password_hash)
    assert not verify_password("different-example-password", password_hash)


@pytest.mark.parametrize("password", ["short", "é" * 37])
def test_password_length_is_validated_in_utf8_bytes(password):
    with pytest.raises(ValueError):
        validate_password(password)


def test_missing_hash_never_authenticates():
    assert not verify_password("safe-example-password", None)
