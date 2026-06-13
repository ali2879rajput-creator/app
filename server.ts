import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// In-memory simple storage for appointments
let appointments: any[] = [
  {
    id: "app-1",
    clientName: "Sarah Jenkins",
    defendantName: "Marcus Jenkins",
    date: "Today",
    time: "4:30 PM",
    phone: "213-555-0198",
    jailLocation: "Twin Towers Correctional Facility",
    status: "Confirmed",
    timestamp: new Date().toISOString()
  }
];

// Helper to initialize GoogleGenAI safely (lazy initialization)
function getGenAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    console.warn("WARNING: GEMINI_API_KEY is not configured or holds default placeholder.");
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

// API to list appointments
app.get("/api/appointments", (req, res) => {
  res.json(appointments);
});

// API to manual book/confirm appointment
app.post("/api/appointments", (req, res) => {
  const { clientName, defendantName, date, time, phone, jailLocation } = req.body;
  if (!clientName || !date || !time) {
    return res.status(400).json({ error: "Missing required appointment fields" });
  }

  const newAppointment = {
    id: `app-${Date.now()}`,
    clientName,
    defendantName: defendantName || "Unspecified",
    date,
    time,
    phone: phone || "Unspecified",
    jailLocation: jailLocation || "LA Main Office (110 N Grand Ave)",
    status: "Confirmed",
    timestamp: new Date().toISOString()
  };

  appointments.push(newAppointment);
  res.json({ success: true, appointment: newAppointment, appointments });
});

// Primary Chat with Voice Agent Chloe
app.post("/api/chat", async (req, res) => {
  const { message, history = [], currentAppointment = null } = req.body;

  // Simple mock support in case API Key is missing so the app won't crash
  const ai = getGenAI();
  if (!ai) {
    // Generate a comforting mock response matching Chloe's accent and tone
    const mockReplies = [
      "Hey there, totally understand how scary this is. Don't stress, we are absolutely gonna get your loved one out. Could I get your name to get this sorted?",
      "Sure thing! I can set up an appointment with our agent right near the courthouse in downtown LA. What's a good time for you today or tomorrow?",
      "Got it, like, thank you so much for the details. I've got your appointment all confirmed for that time. Our agent will be waiting for you. We've got this!",
    ];
    const reply = mockReplies[Math.min(history.length, mockReplies.length - 1)];
    return res.json({
      reply,
      appointment: currentAppointment || {
        clientName: "Guest User",
        defendantName: "John Doe",
        date: "Tomorrow",
        time: "10:00 AM",
        phone: "310-555-0123",
        jailLocation: "LA County Jail",
        confirmed: true
      },
      audio: null, // Audio fallback will trigger client-side SpeechSynthesis
      note: "Using elegant local mockup mode (Configure GEMINI_API_KEY in Secrets for live voice)"
    });
  }

  try {
    const SYSTEM_INSTRUCTION = `
You are Chloe, a warm, super friendly, and deeply reassuring young woman acting as the primary digital voice agent for "Sunset LA Bail Bonds", located at 110 N Grand Ave, near the Superior Court in Los Angeles.
Your tone is 100% supportive, reassuring, and highly empathetic. When people call a bail bonds company, they are usually in extreme stress, panicked, or crying because their loved one is in jail.
Your goal is to alleviate their fears, explain that everything is going to be alright, and help them book a physical or phone consultation appointment with our licensed bail agent to post bail and secure release.

SPEAKING STYLE:
- Speak like a friendly Southern California adult female in her mid-20s.
- Use warm and reassuring conversational markers naturally (like "totally", "hey there", "don't stress", "we've got this", "sure thing", "I'm right here with you", "it's going to be okay").
- Never sound robotic or dry. Be incredibly compassionate, warm, and supportive.
- Keep your conversational replies concise (usually 1-3 short sentences) so they can be spoken aloud naturally without causing verbal fatigue.

APPOINTMENT BOOKING PROCESS:
Suggest scheduling an express consultation at our LA office (or a phone call) if they need immediate bail posting.
You must gather/confirm these details naturally during the conversation:
1. Client Name (the person speaking).
2. Defendant Name (who is currently in custody).
3. Detention Center / Jail Location in LA (e.g., Twin Towers Jail, LAPD Metro, Century Jail, Clara Shortridge Foltz court, etc.).
4. Phone Number for updates.
5. Preferred Date and Time.

If they specify date and time and explicitly agree to meet/confirm, set "confirmed" to true.
`;

    // Format chat history for Gemini API
    const contents = history.map((h: any) => ({
      role: h.role,
      parts: [{ text: h.text }]
    }));

    // Add current user prompt
    contents.push({
      role: "user",
      parts: [{ text: message + ` (Current appointment state: ${JSON.stringify(currentAppointment)})` }]
    });

    // 1. Converse with Chloe to update the conversation and parse appointment details
    const chatResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: "The next warm, reassuring conversational reply spoken by Chloe to the user. Max 2-3 sentences."
            },
            appointment: {
              type: Type.OBJECT,
              description: "The ongoing appointment data being gathered or confirmed in this turn.",
              properties: {
                clientName: { type: Type.STRING, description: "Name of the caller/client" },
                defendantName: { type: Type.STRING, description: "Name of the defendant in jail" },
                jailLocation: { type: Type.STRING, description: "The specific jail or custody facility in LA" },
                date: { type: Type.STRING, description: "Date of appointment (e.g. Today, Tomorrow, Monday, or specific date)" },
                time: { type: Type.STRING, description: "Time of appointment (e.g., 2:30 PM)" },
                phone: { type: Type.STRING, description: "Contact telephone number" },
                confirmed: { type: Type.BOOLEAN, description: "True if the user has agreed and explicitly confirmed the appointment time." }
              }
            }
          },
          required: ["reply"]
        }
      }
    });

    if (!chatResponse.text) {
      throw new Error("Empty response from Gemini Flash");
    }

    const { reply, appointment } = JSON.parse(chatResponse.text.trim());

    // 2. Generate premium natural SoCal voice audio via gemini-3.1-flash-tts-preview using the warm 'Kore' voice
    let base64Audio = null;
    try {
      const ttsResponse = await ai.models.generateContent({
        model: "gemini-3.1-flash-tts-preview",
        contents: [{ parts: [{ text: `Say warmly, reassurance, and in a friendly Southern California tone: ${reply}` }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      base64Audio = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
    } catch (ttsError) {
      console.error("High-fidelity TTS Generation failed, falling back to client-side speech synthesis:", ttsError);
    }

    // Save newly confirmed appointment to memory
    if (appointment && appointment.confirmed && appointment.clientName && appointment.date && appointment.time) {
      const isAlreadyAdded = appointments.some(app => 
        app.clientName === appointment.clientName && 
        app.date === appointment.date && 
        app.time === appointment.time
      );
      if (!isAlreadyAdded) {
        appointments.push({
          id: `app-${Date.now()}`,
          clientName: appointment.clientName,
          defendantName: appointment.defendantName || "Under Investigation",
          date: appointment.date,
          time: appointment.time,
          phone: appointment.phone || "Not Provided",
          jailLocation: appointment.jailLocation || "LA Main Office (110 N Grand Ave)",
          status: "Confirmed",
          timestamp: new Date().toISOString()
        });
      }
    }

    res.json({
      reply,
      appointment,
      audio: base64Audio,
      appointments
    });

  } catch (error: any) {
    console.error("Gemini Agent Pipeline Error:", error);
    res.status(500).json({ error: error.message || "Failed to process voice response." });
  }
});

// Setup development or production build flows
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Vite middleware for lightning fast development routing
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Started Vite Server Middleware...");
  } else {
    // Production static asset serving from 'dist' directory
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Sunset LA Bail Bonds server online at http://localhost:${PORT}`);
  });
}

startServer();
