import hashlib
import os
import secrets
from typing import Optional
from urllib.parse import quote

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

import models
from classifier import classify
from database import Base, engine, get_db
from matching import distance_km

Base.metadata.create_all(bind=engine)

app = FastAPI(title="CareBridge API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

ROLES = {"elderly", "volunteer", "family", "admin"}
ADMIN_CODE = os.getenv("ADMIN_CODE", "carebridge-admin")


# ---------- helpers ----------
def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()
    return f"{salt}${digest}"


def check_password(password, stored):
    salt = stored.split("$")[0]
    return secrets.compare_digest(hash_password(password, salt), stored)


def digits(phone):
    return "".join(ch for ch in phone if ch.isdigit())


def user_out(u):
    return {"id": u.id, "name": u.name, "phone": u.phone, "role": u.role,
            "verified": u.verified, "lat": u.lat, "lng": u.lng}


def get_user(db, user_id, role=None):
    user = db.get(models.User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if role and user.role != role:
        raise HTTPException(403, f"Only {role} accounts can do this")
    return user


def notify(db, user_id, message):
    db.add(models.Notification(user_id=user_id, message=message))


def request_out(r, db, show_otp=False):
    requester = db.get(models.User, r.user_id)
    volunteer = db.get(models.User, r.volunteer_id) if r.volunteer_id else None
    out = {
        "id": r.id, "text": r.text, "category": r.category, "status": r.status,
        "lat": r.lat, "lng": r.lng, "bundle_id": r.bundle_id,
        "requester": requester.name if requester else "",
        "volunteer": volunteer.name if volunteer else None,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }
    if show_otp:
        out["otp"] = r.otp
        out["rated"] = db.query(models.Feedback).filter_by(request_id=r.id).first() is not None
    return out


# ---------- schemas ----------
class RegisterIn(BaseModel):
    name: str
    phone: str
    password: str
    role: str
    admin_code: Optional[str] = None


class LoginIn(BaseModel):
    phone: str
    password: str


class LocationIn(BaseModel):
    user_id: int
    lat: float
    lng: float


class ContactIn(BaseModel):
    user_id: int
    name: str
    phone: str


class RequestIn(BaseModel):
    user_id: int
    text: str
    lat: float
    lng: float


class AcceptIn(BaseModel):
    volunteer_id: int


class CompleteIn(BaseModel):
    volunteer_id: int
    otp: str


class EmergencyIn(BaseModel):
    user_id: int
    lat: Optional[float] = None
    lng: Optional[float] = None


class FeedbackIn(BaseModel):
    request_id: int
    user_id: int
    rating: int
    comment: str = ""


# ---------- accounts ----------
@app.get("/")
def health():
    return {"app": "CareBridge", "status": "running"}


@app.post("/register")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if body.role not in ROLES:
        raise HTTPException(400, "Role must be elderly, volunteer, family or admin")
    if body.role == "admin" and body.admin_code != ADMIN_CODE:
        raise HTTPException(403, "Wrong admin code")
    if db.query(models.User).filter_by(phone=body.phone).first():
        raise HTTPException(400, "This phone number is already registered")
    user = models.User(name=body.name, phone=body.phone, role=body.role,
                       password_hash=hash_password(body.password),
                       verified=(body.role != "volunteer"))
    db.add(user)
    db.commit()
    return user_out(user)


@app.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(models.User).filter_by(phone=body.phone).first()
    if not user or not check_password(body.password, user.password_hash):
        raise HTTPException(401, "Wrong phone number or password")
    return user_out(user)


@app.get("/users/{user_id}")
def me(user_id: int, db: Session = Depends(get_db)):
    return user_out(get_user(db, user_id))


@app.post("/location")
def update_location(body: LocationIn, db: Session = Depends(get_db)):
    user = get_user(db, body.user_id)
    user.lat, user.lng = body.lat, body.lng
    db.commit()
    return {"ok": True}


# ---------- emergency contacts ----------
@app.get("/contacts/{user_id}")
def list_contacts(user_id: int, db: Session = Depends(get_db)):
    rows = db.query(models.EmergencyContact).filter_by(user_id=user_id).all()
    return [{"id": c.id, "name": c.name, "phone": c.phone} for c in rows]


@app.post("/contacts")
def add_contact(body: ContactIn, db: Session = Depends(get_db)):
    get_user(db, body.user_id, "elderly")
    db.add(models.EmergencyContact(user_id=body.user_id, name=body.name, phone=body.phone))
    db.commit()
    return {"ok": True}


@app.delete("/contacts/{contact_id}")
def delete_contact(contact_id: int, db: Session = Depends(get_db)):
    contact = db.get(models.EmergencyContact, contact_id)
    if contact:
        db.delete(contact)
        db.commit()
    return {"ok": True}


# ---------- help requests ----------
@app.post("/requests")
def create_request(body: RequestIn, db: Session = Depends(get_db)):
    user = get_user(db, body.user_id, "elderly")
    if not body.text.strip():
        raise HTTPException(400, "Please describe what help you need")
    category = classify(body.text)
    req = models.HelpRequest(user_id=user.id, text=body.text.strip(), category=category,
                             lat=body.lat, lng=body.lng)
    db.add(req)
    db.flush()

    # Smart request bundling: same category, open, within 2 km -> share a bundle
    others = db.query(models.HelpRequest).filter(
        models.HelpRequest.status == "open",
        models.HelpRequest.category == category,
        models.HelpRequest.id != req.id,
    ).all()
    for other in others:
        if distance_km(req.lat, req.lng, other.lat, other.lng) <= 2:
            bundle = other.bundle_id or other.id
            other.bundle_id = bundle
            req.bundle_id = bundle
            break

    # Notification service: tell verified volunteers within 10 km
    volunteers = db.query(models.User).filter_by(role="volunteer", verified=True).all()
    for v in volunteers:
        if distance_km(req.lat, req.lng, v.lat, v.lng) <= 10:
            notify(db, v.id, f"New {category} request near you from {user.name}")
    db.commit()
    return request_out(req, db, show_otp=True)


@app.get("/requests/user/{user_id}")
def my_requests(user_id: int, db: Session = Depends(get_db)):
    rows = db.query(models.HelpRequest).filter_by(user_id=user_id) \
        .order_by(models.HelpRequest.id.desc()).all()
    return [request_out(r, db, show_otp=True) for r in rows]


@app.get("/requests/nearby")
def nearby_requests(volunteer_id: int, radius: float = 10, db: Session = Depends(get_db)):
    vol = get_user(db, volunteer_id, "volunteer")
    if not vol.verified:
        raise HTTPException(403, "Your account is waiting for admin verification")
    rows = db.query(models.HelpRequest).filter_by(status="open").all()
    result = []
    for r in rows:
        d = distance_km(vol.lat, vol.lng, r.lat, r.lng)
        if d <= radius:
            item = request_out(r, db)
            item["distance_km"] = round(d, 2)
            result.append(item)
    return sorted(result, key=lambda x: x["distance_km"])


@app.get("/requests/mine/{volunteer_id}")
def volunteer_tasks(volunteer_id: int, db: Session = Depends(get_db)):
    rows = db.query(models.HelpRequest).filter_by(volunteer_id=volunteer_id) \
        .order_by(models.HelpRequest.id.desc()).all()
    return [request_out(r, db) for r in rows]


@app.post("/requests/{request_id}/accept")
def accept_request(request_id: int, body: AcceptIn, db: Session = Depends(get_db)):
    vol = get_user(db, body.volunteer_id, "volunteer")
    if not vol.verified:
        raise HTTPException(403, "Your account is waiting for admin verification")
    req = db.get(models.HelpRequest, request_id)
    if not req or req.status != "open":
        raise HTTPException(400, "This request is no longer available")
    group = [req]
    if req.bundle_id:
        group = db.query(models.HelpRequest).filter_by(bundle_id=req.bundle_id, status="open").all()
    for r in group:
        r.status = "assigned"
        r.volunteer_id = vol.id
        r.otp = f"{secrets.randbelow(10000):04d}"
        notify(db, r.user_id, f"{vol.name} is coming to help with your request. "
                              f"Your OTP is {r.otp}. Tell it to the volunteer when they arrive.")
    db.commit()
    return {"accepted": len(group)}


@app.post("/requests/{request_id}/complete")
def complete_request(request_id: int, body: CompleteIn, db: Session = Depends(get_db)):
    req = db.get(models.HelpRequest, request_id)
    if not req or req.status != "assigned" or req.volunteer_id != body.volunteer_id:
        raise HTTPException(400, "This request cannot be completed")
    if body.otp.strip() != req.otp:
        raise HTTPException(400, "Wrong OTP. Ask the elderly person to read it from their screen.")
    req.status = "completed"
    notify(db, req.user_id, "Your request is complete. Please rate your volunteer.")
    db.commit()
    return {"ok": True}


# ---------- volunteers, notifications, feedback ----------
@app.get("/volunteers/nearby")
def nearby_volunteers(lat: float, lng: float, radius: float = 10, db: Session = Depends(get_db)):
    rows = db.query(models.User).filter_by(role="volunteer", verified=True).all()
    result = []
    for v in rows:
        d = distance_km(lat, lng, v.lat, v.lng)
        if d <= radius and (v.lat or v.lng):
            result.append({"id": v.id, "name": v.name, "lat": v.lat, "lng": v.lng,
                           "distance_km": round(d, 2)})
    return sorted(result, key=lambda x: x["distance_km"])


@app.get("/notifications/{user_id}")
def notifications(user_id: int, db: Session = Depends(get_db)):
    rows = db.query(models.Notification).filter_by(user_id=user_id) \
        .order_by(models.Notification.id.desc()).limit(20).all()
    return [{"id": n.id, "message": n.message, "created_at": n.created_at.isoformat()} for n in rows]


@app.post("/feedback")
def feedback(body: FeedbackIn, db: Session = Depends(get_db)):
    if not 1 <= body.rating <= 5:
        raise HTTPException(400, "Rating must be between 1 and 5")
    db.add(models.Feedback(request_id=body.request_id, user_id=body.user_id,
                           rating=body.rating, comment=body.comment))
    db.commit()
    return {"ok": True}


# ---------- emergency button ----------
@app.post("/emergency")
def emergency(body: EmergencyIn, db: Session = Depends(get_db)):
    user = get_user(db, body.user_id, "elderly")
    contacts = db.query(models.EmergencyContact).filter_by(user_id=user.id).all()
    if not contacts:
        raise HTTPException(400, "Please add at least one emergency contact first")

    if body.lat is not None and body.lng is not None:
        map_link = f"https://www.openstreetmap.org/?mlat={body.lat}&mlon={body.lng}#map=17/{body.lat}/{body.lng}"
        message = f"EMERGENCY! {user.name} needs help right now. Live location: {map_link}"
    else:
        map_link = None
        message = f"EMERGENCY! {user.name} needs help right now. Location is not available, please call immediately."

    db.add(models.Emergency(user_id=user.id, lat=body.lat, lng=body.lng, message=message))

    alerts = []
    contact_digits = set()
    for c in contacts:
        d = digits(c.phone)
        contact_digits.add(d)
        alerts.append({"name": c.name, "phone": c.phone,
                       "whatsapp": f"https://wa.me/{d}?text={quote(message)}",
                       "sms": f"sms:{c.phone}?body={quote(message)}",
                       "call": f"tel:{c.phone}"})

    # Family dashboard + admins + nearby volunteers
    for u in db.query(models.User).filter(models.User.role.in_(["family", "admin"])).all():
        if u.role == "admin" or digits(u.phone) in contact_digits:
            notify(db, u.id, message)
    db.commit()
    return {"message": message, "map_link": map_link, "alerts": alerts}


def emergency_out(e, db):
    u = db.get(models.User, e.user_id)
    link = None
    if e.lat is not None and e.lng is not None:
        link = f"https://www.openstreetmap.org/?mlat={e.lat}&mlon={e.lng}#map=17/{e.lat}/{e.lng}"
    return {"id": e.id, "name": u.name if u else "", "message": e.message,
            "map_link": link, "created_at": e.created_at.isoformat()}


@app.get("/emergencies/family/{user_id}")
def family_emergencies(user_id: int, db: Session = Depends(get_db)):
    fam = get_user(db, user_id, "family")
    mine = digits(fam.phone)
    elderly_ids = {c.user_id for c in db.query(models.EmergencyContact).all() if digits(c.phone) == mine}
    rows = db.query(models.Emergency).filter(models.Emergency.user_id.in_(list(elderly_ids))) \
        .order_by(models.Emergency.id.desc()).all() if elderly_ids else []
    return [emergency_out(e, db) for e in rows]


# ---------- admin dashboard ----------
@app.get("/admin/volunteers")
def admin_volunteers(admin_id: int, db: Session = Depends(get_db)):
    get_user(db, admin_id, "admin")
    rows = db.query(models.User).filter_by(role="volunteer").order_by(models.User.id.desc()).all()
    return [user_out(v) for v in rows]


@app.post("/admin/volunteers/{volunteer_id}/verify")
def admin_verify(volunteer_id: int, admin_id: int, db: Session = Depends(get_db)):
    get_user(db, admin_id, "admin")
    vol = get_user(db, volunteer_id, "volunteer")
    vol.verified = True
    notify(db, vol.id, "Your volunteer account is verified. You can now accept requests.")
    db.commit()
    return {"ok": True}


@app.get("/admin/requests")
def admin_requests(admin_id: int, db: Session = Depends(get_db)):
    get_user(db, admin_id, "admin")
    rows = db.query(models.HelpRequest).order_by(models.HelpRequest.id.desc()).limit(100).all()
    return [request_out(r, db) for r in rows]


@app.get("/admin/emergencies")
def admin_emergencies(admin_id: int, db: Session = Depends(get_db)):
    get_user(db, admin_id, "admin")
    rows = db.query(models.Emergency).order_by(models.Emergency.id.desc()).limit(50).all()
    return [emergency_out(e, db) for e in rows]


@app.get("/admin/feedback")
def admin_feedback(admin_id: int, db: Session = Depends(get_db)):
    get_user(db, admin_id, "admin")
    rows = db.query(models.Feedback).order_by(models.Feedback.id.desc()).limit(50).all()
    return [{"id": f.id, "request_id": f.request_id, "rating": f.rating, "comment": f.comment} for f in rows]
