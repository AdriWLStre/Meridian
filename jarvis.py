"""JARVIS: a small local AI agent with a to-do list and long-term memory.

Setup:  pip install ollama   then   ollama pull llama3.2
Run:    python jarvis.py
Another model: set the JARVIS_MODEL environment variable.
"""
import os
import sqlite3
import webbrowser
from datetime import datetime
from pathlib import Path

from ollama import chat

MODEL = os.getenv("JARVIS_MODEL", "llama3.2")
DB = sqlite3.connect(Path(__file__).with_name("jarvis.db"))
DB.execute("CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, text TEXT, done INTEGER DEFAULT 0)")
DB.execute("CREATE TABLE IF NOT EXISTS facts (id INTEGER PRIMARY KEY, text TEXT)")


# ---- Tools. The docstrings tell the model what each one does. ----

def add_task(text: str) -> str:
    """Add a task to the to-do list.

    Args:
        text: What needs doing
    """
    with DB:
        cur = DB.execute("INSERT INTO tasks (text) VALUES (?)", (text,))
    return f"Added task {cur.lastrowid}: {text}"


def list_tasks() -> str:
    """List the open tasks with their ID numbers."""
    rows = DB.execute("SELECT id, text FROM tasks WHERE done = 0").fetchall()
    return "\n".join(f"{i}. {t}" for i, t in rows) or "No open tasks."


def complete_task(task_id: int) -> str:
    """Mark a task as done.

    Args:
        task_id: The task's ID number from list_tasks
    """
    with DB:
        cur = DB.execute("UPDATE tasks SET done = 1 WHERE id = ? AND done = 0", (int(task_id),))
    return "Done." if cur.rowcount else "No open task has that ID."


def remember(fact: str) -> str:
    """Save a lasting fact about the user, such as a name or preference.

    Args:
        fact: The fact to save
    """
    with DB:
        DB.execute("INSERT INTO facts (text) VALUES (?)", (fact,))
    return "Saved."


def open_website(url: str) -> str:
    """Open a website in the user's browser.

    Args:
        url: Full address starting with https://
    """
    if not url.startswith("https://"):
        return "Refused: only https:// addresses are allowed."
    if input(f"Open {url}? (y/n) ").strip().lower() != "y":
        return "The user declined."
    webbrowser.open(url)
    return "Opened."


TOOLS = {f.__name__: f for f in (add_task, list_tasks, complete_task, remember, open_website)}


def system_prompt() -> str:
    facts = [r[0] for r in DB.execute("SELECT text FROM facts")]
    return (
        "You are JARVIS, a concise, slightly witty personal assistant. "
        "Use tools when the user asks for something they cover. "
        "Never claim you did something unless a tool confirmed it. "
        f"Current time: {datetime.now():%A %d %B %Y, %H:%M}. "
        f"Known facts about the user: {'; '.join(facts) or 'none yet'}."
    )


def run_tool(name: str, args: dict) -> str:
    if name not in TOOLS:
        return f"Unknown tool: {name}"
    try:
        return TOOLS[name](**args)
    except Exception as e:  # send the error back so the model can recover
        return f"Tool error: {e}"


def ask(history: list, text: str) -> str:
    history.append({"role": "user", "content": text})
    for _ in range(5):  # cap tool rounds so it can't loop forever
        messages = [{"role": "system", "content": system_prompt()}] + history
        msg = chat(model=MODEL, messages=messages, tools=list(TOOLS.values())).message
        history.append(msg)
        if not msg.tool_calls:
            return msg.content
        for call in msg.tool_calls:
            name = call.function.name
            result = run_tool(name, call.function.arguments)
            print(f"  [{name}] {result}")
            history.append({"role": "tool", "tool_name": name, "content": result})
    return "I got stuck in a loop. Try rephrasing that."


def main():
    print(f"JARVIS online ({MODEL}). Type 'exit' to quit.")
    history = []
    while True:
        try:
            text = input("You: ").strip()
            if text.lower() in ("exit", "quit"):
                break
            if text:
                print("JARVIS:", ask(history, text))
        except (KeyboardInterrupt, EOFError):
            break
        except Exception as e:
            print(f"Error: {e}\nIs Ollama running, and did you pull {MODEL}?")


if __name__ == "__main__":
    main()
