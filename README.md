# NutriBot — AI Nutrition Agent
### Powered by IBM Watsonx.ai with Granite Models

---

## 📋 Project Overview

NutriBot is a full-stack AI-powered nutrition web application built with:
- **Backend**: Python Flask + IBM Watsonx.ai (`ibm/granite-3-3-8b-instruct`)
- **Frontend**: Bootstrap 5.3, vanilla JS, Canvas API, dark mode
- **Features**: Chat UI, Meal Planner, BMI/TDEE Calculator, Family Profiles, Food Analyzer, Water Tracker

---

## 🗂️ Project Structure

```
NutritionAgent/
├── app.py                  ← Flask backend + Watsonx.ai integration
├── agent_config.py         ← AGENT_INSTRUCTIONS — customize AI behavior here
├── requirements.txt        ← Python dependencies
├── .env.example            ← Environment variable template
├── .env                    ← Your secrets (create from .env.example — do not commit!)
├── templates/
│   └── index.html          ← Main frontend HTML
└── static/
    ├── css/
    │   └── style.css       ← Custom styles
    └── js/
        └── app.js          ← Frontend logic
```

---

## 🚀 Quick Start

### 1. Prerequisites

- Python 3.10+ installed
- IBM Cloud account (free tier works)
- IBM Watsonx.ai project created

### 2. Clone / Navigate to project

```bash
cd NutritionAgent
```

### 3. Create a virtual environment

```bash
# Windows
python -m venv venv
venv\Scripts\activate

# macOS / Linux
python3 -m venv venv
source venv/bin/activate
```

### 4. Install dependencies

```bash
pip install -r requirements.txt
```

### 5. Configure your IBM credentials

```bash
# Copy the template
cp .env.example .env   # Windows: copy .env.example .env
```

Edit `.env` and fill in:
```env
IBM_API_KEY=your_actual_ibm_cloud_api_key
WATSONX_PROJECT_ID=your_watsonx_project_id
WATSONX_URL=https://us-south.ml.cloud.ibm.com
FLASK_SECRET_KEY=your-random-secret-key
```

### 6. Run the application

```bash
python app.py
```

Open your browser at: **http://localhost:5000**

---

## 🔑 Getting IBM Watsonx.ai Credentials

### IBM Cloud API Key
1. Go to [cloud.ibm.com](https://cloud.ibm.com)
2. Click your profile → **Manage** → **Access (IAM)**
3. Go to **API Keys** → **Create an IBM Cloud API key**
4. Copy and save the key immediately

### Watsonx Project ID
1. Go to [dataplatform.cloud.ibm.com](https://dataplatform.cloud.ibm.com)
2. Open **IBM watsonx** → **Projects**
3. Create a new project or open an existing one
4. Go to **Manage** tab → Copy the **Project ID**

---

## 🤖 Customizing Agent Behavior

All AI behavior is controlled by `agent_config.py`. Edit the `AGENT_INSTRUCTIONS` dictionary:

```python
# Change the agent's name and persona
"identity": {
    "name": "MyNutriCoach",
    "role": "Specialized Diabetes Nutrition Expert",
    ...
}

# Change tone
"tone": {
    "style": "clinical",
    "use_emojis": False,
    ...
}

# Enable/disable diet specializations
"diet_specialization": {
    "diabetes_friendly": True,
    "keto": False,
    ...
}

# Indian food settings
"indian_food": {
    "enabled": True,
    "regional_cuisines": ["South Indian", "Kerala"],
    ...
}

# Safety thresholds
"safety_rules": {
    "min_daily_calories_female": 1200,
    "min_daily_calories_male": 1500,
    ...
}
```

---

## 🌐 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | Main web application |
| POST | `/api/chat` | Chat with NutriBot AI |
| POST | `/api/clear-chat` | Clear conversation history |
| POST | `/api/bmi` | BMI + TDEE + Macro calculation |
| POST | `/api/meal-plan` | Generate AI meal plan |
| POST | `/api/analyze-food` | Nutritional analysis of food |
| POST | `/api/family-plan` | Family nutrition recommendations |
| POST | `/api/save-profile` | Save user profile to session |
| GET | `/api/get-profile` | Retrieve current profile |
| GET | `/api/quick-suggestions` | Time-aware suggestion chips |
| GET | `/api/health` | Health check & status |

### Example Chat Request
```bash
curl -X POST http://localhost:5000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Give me a high-protein vegetarian breakfast"}'
```

### Example BMI Request
```bash
curl -X POST http://localhost:5000/api/bmi \
  -H "Content-Type: application/json" \
  -d '{"weight": 65, "height": 165, "age": 28, "gender": "female", "activity": "moderately_active", "goal": "weight_loss"}'
```

---

## 🚢 Deployment

### Option 1 — Gunicorn (Production, Linux/macOS)

```bash
pip install gunicorn
gunicorn -w 4 -b 0.0.0.0:5000 app:app
```

### Option 2 — IBM Code Engine (Recommended for IBM Stack)

1. **Build the Docker image**:
```dockerfile
# Dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 5000
CMD ["gunicorn", "-w", "2", "-b", "0.0.0.0:5000", "app:app"]
```

```bash
docker build -t nutribot .
docker run -p 5000:5000 --env-file .env nutribot
```

2. **Deploy to IBM Code Engine**:
```bash
ibmcloud ce application create \
  --name nutribot \
  --image <your-registry>/nutribot:latest \
  --env-from-secret nutribot-secrets \
  --port 5000
```

### Option 3 — Railway / Render (Easy Cloud Deploy)

1. Push code to GitHub (ensure `.env` is in `.gitignore`)
2. Connect repo to Railway or Render
3. Set environment variables in the platform dashboard
4. Set start command: `gunicorn app:app`

### Option 4 — Windows (Production with Waitress)

```bash
pip install waitress
python -c "from waitress import serve; from app import app; serve(app, host='0.0.0.0', port=5000)"
```

---

## 🔒 Security Best Practices

1. **Never commit `.env`** — add it to `.gitignore`:
   ```
   .env
   venv/
   __pycache__/
   flask_session/
   ```

2. **Change the Flask secret key** in production
3. **Use HTTPS** in production deployments
4. **Rate-limit the `/api/chat` endpoint** if deploying publicly:
   ```bash
   pip install flask-limiter
   ```

---

## 🎨 UI Features

| Feature | Description |
|---------|-------------|
| 💬 Chat | Real-time AI chat with markdown rendering |
| 🌙 Dark Mode | Toggle with persistent localStorage preference |
| 📊 Dashboard | Macro donut chart, stats cards, water tracker |
| 🍽️ Meal Planner | AI-generated 7-day plans with settings |
| ⚖️ BMI Calculator | BMI + TDEE + personalized macro targets |
| 👨‍👩‍👧‍👦 Family Planner | Multi-member nutrition recommendations |
| 👤 Profile | Personalized AI responses based on your profile |
| 📱 Responsive | Mobile-first Bootstrap layout |

---

## 🧠 Granite Model Details

| Model | Context | Best For |
|-------|---------|----------|
| `ibm/granite-3-3-8b-instruct` | 128k | **Default** — balanced speed & quality |
| `ibm/granite-3-3-2b-instruct` | 128k | Ultra-fast responses |
| `ibm/granite-13b-instruct-v2` | 8k | Detailed long-form plans |

To change the model, edit `app.py`:
```python
WATSONX_MODEL_ID = "ibm/granite-3-3-8b-instruct"
```

---

## 📄 License

MIT License — free to use, modify, and deploy.

---

*Made with ❤️ using IBM Watsonx.ai + Granite + Flask*
