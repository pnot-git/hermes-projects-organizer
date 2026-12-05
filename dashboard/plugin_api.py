"""An isolated project index. Hermes' session database is never written."""
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

router = APIRouter()
PROFILE = Query(default="", max_length=128, pattern=r"^[a-zA-Z0-9_.-]*$")

def db_path():
    from hermes_constants import get_hermes_home
    return Path(get_hermes_home()) / "plugin-data" / "project-sessions" / "projects.sqlite3"

def connect():
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    db = sqlite3.connect(path, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS projects (
        profile TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
        description TEXT NOT NULL, drive TEXT NOT NULL, links TEXT NOT NULL,
        PRIMARY KEY (profile,id))""")
    return db

class Project(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=3000)
    drive: str = Field(default="", max_length=2048)
    sessions: list[str] = Field(default_factory=list, max_length=10000)

def valid_session(x):
    return bool(x) and len(x) <= 160 and all(c.isalnum() or c in "-_." for c in x)

def normalized(p):
    name, drive = p.name.strip(), p.drive.strip()
    if not name:
        raise HTTPException(422, "A project name is required.")
    if drive:
        try:
            url = urlsplit(drive)
            valid = url.scheme == "https" and url.netloc == "drive.google.com"
        except ValueError:
            valid = False
        if not valid:
            raise HTTPException(422, "Enter an HTTPS drive.google.com link or leave it blank.")
    if any(not valid_session(x) for x in p.sessions):
        raise HTTPException(422, "Invalid session ID.")
    return name, p.description.strip(), drive, json.dumps(list(dict.fromkeys(p.sessions)))

@router.get("/index")
def index(profile: str = PROFILE):
    with closing(connect()) as db:
        rows = db.execute("SELECT id,name,description,drive,links FROM projects WHERE profile=? ORDER BY name COLLATE NOCASE,id",(profile,))
        return {"projects":[{"id":r["id"],"name":r["name"],"description":r["description"],"drive":r["drive"],"sessions":json.loads(r["links"])} for r in rows]}

@router.post("/index", status_code=201)
def create(project: Project, profile: str = PROFILE):
    key = uuid4().hex
    vals = normalized(project)
    with closing(connect()) as db, db:
        db.execute("INSERT INTO projects VALUES (?,?,?,?,?,?)", (profile,key,*vals))
    return {"id":key}

@router.put("/index/{key}")
def update(key: str, project: Project, profile: str = PROFILE):
    vals = normalized(project)
    with closing(connect()) as db, db:
        cur = db.execute("UPDATE projects SET name=?,description=?,drive=?,links=? WHERE profile=? AND id=?",(*vals,profile,key))
        if not cur.rowcount:
            raise HTTPException(404, "Project not found.")
    return {"id":key}

@router.delete("/index/{key}")
def remove(key: str, profile: str = PROFILE):
    with closing(connect()) as db, db:
        cur = db.execute("DELETE FROM projects WHERE profile=? AND id=?",(profile,key))
        if not cur.rowcount:
            raise HTTPException(404, "Project not found.")
    return {"id":key}

class SessionLink(BaseModel):
    session: str = Field(min_length=1, max_length=160)

@router.post("/index/{key}/link")
def add_link(key: str, body: SessionLink, profile: str = PROFILE):
    if not valid_session(body.session):
        raise HTTPException(422, "Invalid session ID.")
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT links FROM projects WHERE profile=? AND id=?", (profile,key)).fetchone()
        if row is None:
            raise HTTPException(404, "Project not found.")
        links = json.loads(row["links"])
        if body.session not in links:
            if len(links) >= 10000:
                raise HTTPException(409, "This project has reached its link limit.")
            links.append(body.session)
            db.execute("UPDATE projects SET links=? WHERE profile=? AND id=?", (json.dumps(links),profile,key))
    return {"id":key,"sessions":links}
