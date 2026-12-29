def complete_admission(c):
    import io
    from PIL import Image

    photo = io.BytesIO()
    Image.new("RGB", (32, 32), "white").save(photo, format="PNG")
    profile = dict(
        phone="9800000001",
        dob="2004-10-11",
        gender="Other",
        college="Test University",
        course="CSE",
        study_year="Year 2",
        institute_type="College",
        blood_group="Unknown",
        state="West Bengal",
        district="Kolkata",
        pincode="700001",
        college_state="West Bengal",
        college_district="Kolkata",
        college_pincode="700107",
        college_city="Kolkata",
        college_address="Campus Road",
        guardian_relation="Father",
        address="Test Road",
        city="Kolkata",
        guardian_name="Guardian",
        guardian_phone="9900000001",
    )
    assert c.patch("/api/me", json=profile).is_success
    for kind in ["photo", "guardian", "government", "institute", "signature"]:
        assert c.post(
            "/api/student/admission/" + kind, files={"file": ("a.png", photo.getvalue(), "image/png")}
        ).is_success
    assert c.get("/api/student/admission").json()["ready"]
