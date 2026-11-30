require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { GoogleGenerativeAI } = require('@google/generative-ai'); // 1. Gemini Import

const app = express();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

app.use(cors());
app.use(express.json());

// Import models
const User = require('./models/User');
const Feedback = require('./models/Feedback');

// Connect to MongoDB Atlas
mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 5000
})
.then(() => console.log('MongoDB Connected Successfully'))
.catch(err => console.error('MongoDB Connection Error:', err));

//
app.get('/', (req, res) => {
    res.send("✈️ Smart Travel AI Backend is fully operational!");
});

//Register a New User
app.post('/api/register', async (req, res) => {
    try {
        const { fullName, email, password } = req.body;
        const newUser = new User({ fullName, email, password });
        await newUser.save();
        res.status(201).json({ message: "User registered successfully!" });
    } catch (error) {
        res.status(500).json({ message: "Error registering user", error: error.message });
    }
});

// Login an Existing User
app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email: email });

        if (!user) {
            return res.status(404).json({ message: "Account not found. Please register first!" });
        }

        if (user.password !== password) {
            return res.status(401).json({ message: "Incorrect password. Try again!" });
        }

        res.status(200).json({ 
            message: "Login successful!", 
            user: { fullName: user.fullName, email: user.email } 
        });

    } catch (error) {
        console.log("LOGIN ERROR: ", error);
        res.status(500).json({ message: "Server error during login", error: error.message });
    }
});

//Submit Feedback
app.post('/api/feedback', async (req, res) => {
    try {
        const { rating, message } = req.body;
        const newFeedback = new Feedback({ rating, message });
        await newFeedback.save();
        res.status(201).json({ message: "Feedback saved successfully!" });
    } catch (error) {
        res.status(500).json({ message: "Error saving feedback", error: error.message });
    }
});

// Generate AI Itinerary (Gemini)
const MODEL_PRIORITY = [
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
    "gemini-3.8-flash"
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.post('/api/generate-itinerary', async (req, res) => {
    const { prompt } = req.body;

    if (!prompt) {
        return res.status(400).json({ error: "Prompt is required" });
    }

    if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "GEMINI_API_KEY is missing in environment variables" });
    }

    let lastError;

    for (const modelName of MODEL_PRIORITY) {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const model = genAI.getGenerativeModel({ model: modelName });
                const result = await model.generateContent(prompt);
                const itinerary = result.response.text();
                return res.json({ success: true, itinerary, modelUsed: modelName });
            } catch (error) {
                lastError = error;
                const status = error.status || 0;
                const isTransient = status === 503 || status === 429 || error.message?.includes("503") || error.message?.includes("429");
                if (isTransient && attempt === 0) {
                    await sleep(1500);
                    continue;
                }
                break;
            }
        }
    }

    console.error("All Gemini models failed:", lastError);
    res.status(503).json({ error: "AI servers are temporarily busy. Please try again in a few seconds." });
});


// START SERVER
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(` Server is running live on port ${PORT}`);
});