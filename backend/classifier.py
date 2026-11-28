# Simple keyword-based request classifier (the "AI Request Classification" box).
CATEGORIES = {
    "Medical": ["medicine", "medicines", "tablet", "pill", "doctor", "hospital", "pharmacy",
                "clinic", "pain", "blood pressure", "injection", "checkup", "appointment"],
    "Groceries": ["grocery", "groceries", "vegetable", "vegetables", "milk", "fruit", "fruits",
                  "rice", "food", "shopping", "store", "market", "bread"],
    "Transport": ["ride", "drive", "taxi", "cab", "bus", "travel", "drop", "pick up", "pickup", "lift"],
    "Household": ["clean", "cleaning", "repair", "fix", "bulb", "gas", "cylinder", "plumber",
                  "electrician", "laundry", "cook", "cooking", "bill", "garbage"],
    "Companionship": ["talk", "lonely", "company", "chat", "visit", "walk", "read", "newspaper"],
}


def classify(text: str) -> str:
    text = text.lower()
    best, best_score = "Other", 0
    for category, words in CATEGORIES.items():
        score = sum(1 for w in words if w in text)
        if score > best_score:
            best, best_score = category, score
    return best
