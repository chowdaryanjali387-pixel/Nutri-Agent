# -*- coding: utf-8 -*-
"""
============================================================
 Nutrition Agent — Flask Backend
 Powered by IBM Watsonx.ai with Granite models
============================================================
"""

import os
import json
import math
import traceback
from datetime import datetime
from flask import Flask, request, jsonify, render_template, session
from dotenv import load_dotenv

from agent_config import build_system_prompt, AGENT_INSTRUCTIONS

# ── Load environment variables ──────────────────────────────
load_dotenv()

# ── Flask App Setup ─────────────────────────────────────────
app = Flask(__name__)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "dev-secret-key-change-in-prod")
app.config["SESSION_TYPE"] = "filesystem"
app.config["JSON_SORT_KEYS"] = False

# ── IBM Watsonx.ai Configuration ────────────────────────────
IBM_API_KEY       = os.getenv("IBM_API_KEY")
WATSONX_PROJECT_ID = os.getenv("WATSONX_PROJECT_ID")
WATSONX_URL       = os.getenv("WATSONX_URL", "https://us-south.ml.cloud.ibm.com")

# ── Model Selection ─────────────────────────────────────────
# Granite models available on Watsonx.ai:
#   ibm/granite-3-3-8b-instruct   — fast, great for chat
#   ibm/granite-3-3-2b-instruct   — ultra-fast, lightweight
#   ibm/granite-13b-instruct-v2   — larger context, detailed plans
WATSONX_MODEL_ID  = "ibm/granite-3-3-8b-instruct"

# ── IAM Token Cache ─────────────────────────────────────────
_iam_token_cache = {"token": None, "expires_at": 0}


def get_iam_token() -> str:
    """Fetch (or return cached) IAM bearer token from IBM Cloud."""
    import time, requests
    now = time.time()
    if _iam_token_cache["token"] and now < _iam_token_cache["expires_at"] - 60:
        return _iam_token_cache["token"]

    resp = requests.post(
        "https://iam.cloud.ibm.com/identity/token",
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "grant_type": "urn:ibm:params:oauth:grant-type:apikey",
            "apikey": IBM_API_KEY,
        },
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    _iam_token_cache["token"] = data["access_token"]
    _iam_token_cache["expires_at"] = now + data.get("expires_in", 3600)
    return _iam_token_cache["token"]


def query_watsonx(user_message: str, conversation_history: list, user_profile: dict = None) -> str:
    """
    Send a message to IBM Watsonx.ai Granite model and return the response.
    Uses the chat/completions-style endpoint with system + user/assistant turns.
    """
    import requests

    if not IBM_API_KEY or not WATSONX_PROJECT_ID:
        return (
            "⚠️ **Configuration Required**: IBM API Key and Watsonx Project ID are not set. "
            "Please copy `.env.example` to `.env` and fill in your credentials."
        )

    try:
        token = get_iam_token()
    except Exception as e:
        return f"⚠️ **Authentication Error**: Could not connect to IBM Cloud IAM. Details: {str(e)}"

    system_prompt = build_system_prompt(user_profile)

    # Build messages array
    messages = [{"role": "system", "content": system_prompt}]
    for turn in conversation_history[-12:]:  # keep last 12 turns for context
        messages.append({"role": turn["role"], "content": turn["content"]})
    messages.append({"role": "user", "content": user_message})

    payload = {
        "model_id": WATSONX_MODEL_ID,
        "project_id": WATSONX_PROJECT_ID,
        "messages": messages,
        "parameters": {
            "max_new_tokens": 1500,
            "temperature": 0.7,
            "top_p": 0.9,
            "top_k": 50,
            "repetition_penalty": 1.1,
        },
    }

    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    url = f"{WATSONX_URL}/ml/v1/text/chat?version=2024-05-31"

    try:
        resp = requests.post(url, headers=headers, json=payload, timeout=90)
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"].strip()
    except requests.exceptions.Timeout:
        return "⚠️ The AI model took too long to respond. Please try again."
    except requests.exceptions.HTTPError as e:
        err_body = ""
        try:
            err_body = e.response.json().get("errors", [{}])[0].get("message", "")
        except Exception:
            pass
        return f"⚠️ **Watsonx API Error** ({e.response.status_code}): {err_body or str(e)}"
    except Exception as e:
        return f"⚠️ **Unexpected Error**: {str(e)}"


# ────────────────────────────────────────────────────────────
#  BMI & Nutrition Calculation Utilities
# ────────────────────────────────────────────────────────────

def calculate_bmi(weight_kg: float, height_cm: float) -> dict:
    """Calculate BMI, category, and healthy weight range."""
    height_m = height_cm / 100
    bmi = weight_kg / (height_m ** 2)
    bmi = round(bmi, 1)

    if bmi < 18.5:
        category = "Underweight"
        color = "info"
        advice = "You may benefit from a calorie-surplus nutrition plan to reach a healthy weight."
    elif 18.5 <= bmi < 25:
        category = "Normal weight"
        color = "success"
        advice = "Great! You're in the healthy BMI range. Focus on maintaining balanced nutrition."
    elif 25 <= bmi < 30:
        category = "Overweight"
        color = "warning"
        advice = "A modest calorie deficit with regular activity can help you reach an optimal weight."
    else:
        category = "Obese"
        color = "danger"
        advice = "Please consult a healthcare provider. A structured nutrition plan can support your journey."

    healthy_min = round(18.5 * (height_m ** 2), 1)
    healthy_max = round(24.9 * (height_m ** 2), 1)

    return {
        "bmi": bmi,
        "category": category,
        "color": color,
        "advice": advice,
        "healthy_range": f"{healthy_min} – {healthy_max} kg",
    }


def calculate_tdee(weight_kg: float, height_cm: float, age: int,
                   gender: str, activity_level: str) -> dict:
    """
    Calculate Basal Metabolic Rate (BMR) using Mifflin-St Jeor equation
    and Total Daily Energy Expenditure (TDEE).
    """
    if gender.lower() in ("male", "m"):
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + 5
    else:
        bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age - 161

    activity_multipliers = {
        "sedentary":      1.2,
        "lightly_active": 1.375,
        "moderately_active": 1.55,
        "very_active":    1.725,
        "super_active":   1.9,
    }
    multiplier = activity_multipliers.get(activity_level, 1.55)
    tdee = round(bmr * multiplier)
    bmr  = round(bmr)

    return {
        "bmr":  bmr,
        "tdee": tdee,
        "weight_loss_calories": max(tdee - 500, AGENT_INSTRUCTIONS["safety_rules"]["min_daily_calories_female"]),
        "weight_gain_calories": tdee + 300,
        "maintain_calories":    tdee,
    }


def calculate_macros(calories: int, goal: str) -> dict:
    """Calculate recommended macronutrient split based on goal."""
    macro_splits = {
        "weight_loss":    {"protein": 0.35, "carbs": 0.40, "fat": 0.25},
        "muscle_gain":    {"protein": 0.30, "carbs": 0.45, "fat": 0.25},
        "maintenance":    {"protein": 0.25, "carbs": 0.50, "fat": 0.25},
        "keto":           {"protein": 0.30, "carbs": 0.05, "fat": 0.65},
        "endurance":      {"protein": 0.20, "carbs": 0.60, "fat": 0.20},
    }
    split = macro_splits.get(goal, macro_splits["maintenance"])
    return {
        "protein_g": round((calories * split["protein"]) / 4),
        "carbs_g":   round((calories * split["carbs"])   / 4),
        "fat_g":     round((calories * split["fat"])     / 9),
        "protein_pct": round(split["protein"] * 100),
        "carbs_pct":   round(split["carbs"]   * 100),
        "fat_pct":     round(split["fat"]     * 100),
    }


# ────────────────────────────────────────────────────────────
#  Flask Routes
# ────────────────────────────────────────────────────────────

@app.route("/")
def index():
    """Serve the main application page."""
    return render_template("index.html")


@app.route("/api/chat", methods=["POST"])
def chat():
    """
    Main chat endpoint.
    Body: { message, user_profile (optional) }
    """
    data = request.get_json(silent=True) or {}
    user_message  = (data.get("message") or "").strip()
    user_profile  = data.get("user_profile") or session.get("user_profile")

    if not user_message:
        return jsonify({"error": "Message cannot be empty"}), 400

    # Maintain conversation history in session
    if "chat_history" not in session:
        session["chat_history"] = []

    history = session["chat_history"]
    reply   = query_watsonx(user_message, history, user_profile)

    # Append turns
    history.append({"role": "user",      "content": user_message})
    history.append({"role": "assistant", "content": reply})
    session["chat_history"] = history[-30:]  # keep last 30 messages
    session.modified = True

    return jsonify({
        "reply":     reply,
        "timestamp": datetime.now().strftime("%I:%M %p"),
    })


@app.route("/api/clear-chat", methods=["POST"])
def clear_chat():
    """Clear conversation history from session."""
    session.pop("chat_history", None)
    return jsonify({"status": "cleared"})


@app.route("/api/save-profile", methods=["POST"])
def save_profile():
    """Save/update user profile in session."""
    data = request.get_json(silent=True) or {}
    session["user_profile"] = data
    session.modified = True
    return jsonify({"status": "saved", "profile": data})


@app.route("/api/get-profile", methods=["GET"])
def get_profile():
    """Retrieve current user profile."""
    return jsonify(session.get("user_profile", {}))


@app.route("/api/bmi", methods=["POST"])
def bmi_endpoint():
    """Calculate BMI and TDEE from user inputs."""
    data = request.get_json(silent=True) or {}
    try:
        weight   = float(data["weight"])
        height   = float(data["height"])
        age      = int(data.get("age", 30))
        gender   = data.get("gender", "female")
        activity = data.get("activity", "moderately_active")
        goal     = data.get("goal", "maintenance")

        bmi_data  = calculate_bmi(weight, height)
        tdee_data = calculate_tdee(weight, height, age, gender, activity)
        macros    = calculate_macros(tdee_data["tdee"], goal)

        return jsonify({
            "bmi":    bmi_data,
            "tdee":   tdee_data,
            "macros": macros,
        })
    except (KeyError, ValueError, TypeError) as e:
        return jsonify({"error": f"Invalid input: {str(e)}"}), 400


@app.route("/api/meal-plan", methods=["POST"])
def generate_meal_plan():
    """Generate a 7-day meal plan via Watsonx.ai."""
    data         = request.get_json(silent=True) or {}
    user_profile = data.get("user_profile") or session.get("user_profile", {})
    preferences  = data.get("preferences", {})

    calories   = preferences.get("calories", 2000)
    diet_type  = preferences.get("diet_type", "balanced")
    cuisine    = preferences.get("cuisine", "Indian")
    goal       = preferences.get("goal", "maintain health")
    days       = preferences.get("days", 7)

    prompt = (
        f"Create a detailed {days}-day {cuisine} meal plan for someone following a "
        f"{diet_type} diet with a daily calorie target of {calories} kcal. "
        f"Goal: {goal}. "
        f"For each day include: Breakfast, Mid-morning snack, Lunch, Evening snack, and Dinner. "
        f"Show approximate calories per meal and daily totals. "
        f"Include a mix of traditional Indian dishes and healthy options. "
        f"Format it clearly day by day."
    )

    reply = query_watsonx(prompt, [], user_profile)
    return jsonify({
        "meal_plan":  reply,
        "timestamp":  datetime.now().strftime("%d %b %Y, %I:%M %p"),
    })


@app.route("/api/analyze-food", methods=["POST"])
def analyze_food():
    """Analyze nutritional content of described food."""
    data      = request.get_json(silent=True) or {}
    food_desc = (data.get("food") or "").strip()

    if not food_desc:
        return jsonify({"error": "Food description required"}), 400

    prompt = (
        f"Provide a detailed nutritional analysis for: {food_desc}\n"
        f"Include: calories, protein, carbohydrates, fats, fiber, key vitamins & minerals, "
        f"glycemic index (if applicable), and health benefits. "
        f"Also rate it as: Excellent / Good / Moderate / Avoid for general health. "
        f"If it's an Indian dish, include traditional preparation notes."
    )

    reply = query_watsonx(prompt, [], session.get("user_profile"))
    return jsonify({"analysis": reply})


@app.route("/api/family-plan", methods=["POST"])
def family_plan():
    """Generate nutrition recommendations for all family members."""
    data    = request.get_json(silent=True) or {}
    members = data.get("members", [])

    if not members:
        return jsonify({"error": "No family members provided"}), 400

    member_desc = "\n".join(
        f"- {m.get('name', 'Member')}: Age {m.get('age', '?')}, "
        f"Gender: {m.get('gender', '?')}, "
        f"Goal: {m.get('goal', 'good health')}, "
        f"Dietary restrictions: {m.get('restrictions', 'none')}"
        for m in members
    )

    prompt = (
        f"Create a comprehensive family nutrition plan for the following family members:\n"
        f"{member_desc}\n\n"
        f"For EACH family member provide:\n"
        f"1. Daily calorie recommendation\n"
        f"2. Key nutritional priorities\n"
        f"3. Suggested meal ideas (breakfast, lunch, dinner)\n"
        f"4. Foods to include and avoid\n"
        f"5. Any special nutritional considerations\n\n"
        f"Also suggest 3 shared family meals that work for everyone. "
        f"Include traditional Indian meal options where possible."
    )

    reply = query_watsonx(prompt, [], None)
    return jsonify({"plan": reply})


@app.route("/api/quick-suggestions", methods=["GET"])
def quick_suggestions():
    """Return context-aware quick-action suggestion chips."""
    hour = datetime.now().hour
    if 5 <= hour < 11:
        time_context = "breakfast"
    elif 11 <= hour < 15:
        time_context = "lunch"
    elif 15 <= hour < 18:
        time_context = "evening snack"
    elif 18 <= hour < 22:
        time_context = "dinner"
    else:
        time_context = "late-night healthy snack"

    suggestions = [
        f"🍽️ Suggest a healthy {time_context}",
        "📊 Analyze my daily nutrition",
        "🥗 Create a 7-day Indian meal plan",
        "💪 High-protein vegetarian meals",
        "🏃 Pre-workout meal ideas",
        "👶 Nutrition plan for my child",
        "🫀 Heart-healthy Indian foods",
        "📋 Grocery list for weight loss",
        "🌙 Light dinner for weight loss",
        "💧 Daily hydration guide",
    ]
    return jsonify({"suggestions": suggestions, "time_context": time_context})


@app.route("/api/health", methods=["GET"])
def health_check():
    """Health check endpoint."""
    return jsonify({
        "status": "ok",
        "model":  WATSONX_MODEL_ID,
        "configured": bool(IBM_API_KEY and WATSONX_PROJECT_ID),
        "agent_name": AGENT_INSTRUCTIONS["identity"]["name"],
    })


# ── Error Handlers ───────────────────────────────────────────

@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Endpoint not found"}), 404


@app.errorhandler(500)
def server_error(e):
    return jsonify({"error": "Internal server error", "details": str(e)}), 500


# ── Entry Point ──────────────────────────────────────────────

if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "True").lower() == "true"
    print(f"""
╔══════════════════════════════════════════════════════╗
║        🥗  NutriBot — AI Nutrition Agent             ║
║        Powered by IBM Watsonx.ai + Granite           ║
╠══════════════════════════════════════════════════════╣
║  URL   : http://localhost:{port:<27}║
║  Model : {WATSONX_MODEL_ID:<43}║
║  Debug : {str(debug):<43}║
║  API   : {'✅ Configured' if IBM_API_KEY else '❌ Not configured (set .env)':<43}║
╚══════════════════════════════════════════════════════╝
    """)
    app.run(host="0.0.0.0", port=port, debug=debug)
