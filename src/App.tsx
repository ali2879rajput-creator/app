import { useState, useEffect, useRef } from "react";
import { 
  Mic, 
  MicOff, 
  Phone, 
  ShieldCheck, 
  Calendar, 
  Clock, 
  User, 
  MapPin, 
  Sparkles, 
  AlertCircle, 
  CheckCircle2, 
  Volume2, 
  Clock3,
  Scale
} from "lucide-react";

interface Appointment {
  id: string;
  clientName: string;
  defendantName: string;
  date: string;
  time: string;
  phone: string;
  jailLocation: string;
  status: string;
  timestamp: string;
}

interface ChloeAppointmentState {
  clientName?: string;
  defendantName?: string;
  jailLocation?: string;
  date?: string;
  time?: string;
  phone?: string;
  confirmed?: boolean;
}

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

export default function App() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  
  // Real-time voice interaction states
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcription, setTranscription] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  
  // Dynamic AI-parsed appointment slots
  const [currentBookingState, setCurrentBookingState] = useState<ChloeAppointmentState>({
    clientName: "",
    defendantName: "",
    jailLocation: "",
    date: "",
    time: "",
    phone: "",
    confirmed: false
  });

  // Hot pre-calculated simulation notes if no API Key
  const [sessionNote, setSessionNote] = useState("");

  // Refs for seamless Audio / Synthesizer control
  const activeAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeAudioCtxRef = useRef<AudioContext | null>(null);
  const recognitionRef = useRef<any>(null);
  const lastActiveTextRef = useRef<string>("");

  // Initialize Speech Recognition hook and fetch current booking tables
  useEffect(() => {
    // Dynamic page title update inside full-stack mount
    document.title = "Sunset LA Bail Bonds - Chloe SoCal Voice Agent";

    fetchAppointments();

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = "en-US";

      rec.onstart = () => {
        setIsListening(true);
        setTranscription("");
        setErrorMessage("");
        stopCurrentAudioPlayback();
        stopCurrentSpeechSynthesis();
      };

      rec.onresult = (e: any) => {
        let interimTranscript = "";
        let finalTranscript = "";
        for (let i = e.resultIndex; i < e.results.length; ++i) {
          const result = e.results[i];
          if (result.isFinal) {
            finalTranscript += result[0].transcript;
          } else {
            interimTranscript += result[0].transcript;
          }
        }
        const text = finalTranscript || interimTranscript;
        setTranscription(text);
        lastActiveTextRef.current = text;
      };

      rec.onerror = (e: any) => {
        console.warn("Speech recognition notice:", e.error);
        if (e.error === "not-allowed") {
          setErrorMessage("To talk with our Voice Agent, please tap the microphone permission prompt in your browser address bar.");
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
        // If there's a finalized transcription, send it automatically!
        const finalVal = lastActiveTextRef.current.trim();
        if (finalVal) {
          submitChatToChloe(finalVal);
          lastActiveTextRef.current = "";
        }
      };

      recognitionRef.current = rec;
    } else {
      console.warn("webkitSpeechRecognition is unsupported in this browser environment.");
      setIsListening(false);
    }
  }, []);

  // Sync state & list from server
  const fetchAppointments = async () => {
    try {
      const res = await fetch("/api/appointments");
      if (res.ok) {
        const data = await res.json();
        setAppointments(data);
      }
    } catch (err) {
      console.error("Error connecting with bonds server database:", err);
    }
  };

  const stopCurrentAudioPlayback = () => {
    if (activeAudioSourceRef.current) {
      try {
        activeAudioSourceRef.current.stop();
      } catch (e) {
        // already stopped
      }
      activeAudioSourceRef.current = null;
    }
  };

  const stopCurrentSpeechSynthesis = () => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  };

  // Sound triggering on dynamic slot completions
  const playInteractionSound = (type: "listening" | "success") => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      if (type === "listening") {
        osc.frequency.setValueAtTime(350, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(520, audioCtx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.15);
      } else if (type === "success") {
        osc.frequency.setValueAtTime(520, audioCtx.currentTime);
        osc.frequency.setValueAtTime(660, audioCtx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      }
    } catch (e) {
      // AudioContext blocks without interaction, skip smoothly
    }
  };

  // Play natural PCM base64 audio at 24kHz directly inside the client
  const playPcmBase64 = async (base64Audio: string) => {
    stopCurrentAudioPlayback();
    stopCurrentSpeechSynthesis();
    setIsSpeaking(true);
    
    try {
      const binaryString = window.atob(base64Audio);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const arrayBuffer = bytes.buffer;
      const int16Array = new Int16Array(arrayBuffer);
      const floatArray = new Float32Array(int16Array.length);
      for (let i = 0; i < int16Array.length; i++) {
        floatArray[i] = int16Array[i] / 32768; // scale into floating decimal bounds
      }
      
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      activeAudioCtxRef.current = audioCtx;
      const buffer = audioCtx.createBuffer(1, floatArray.length, 24000);
      buffer.copyToChannel(floatArray, 0);
      
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      
      source.onended = () => {
        setIsSpeaking(false);
      };
      
      activeAudioSourceRef.current = source;
      source.start(0);
    } catch (err) {
      console.warn("PCM voice decoding failed, applying local speech synthesis as backup:", err);
      setIsSpeaking(false);
    }
  };

  // Fallback beautiful local female voice synthesizer
  const playSynthesisFallback = (text: string) => {
    stopCurrentSpeechSynthesis();
    setIsSpeaking(true);
    
    if (window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      
      // Attempt premium comforting female options matching Chloe's requested profile
      const preferredNames = ["Samantha", "Google US English", "Victoria", "Hazel", "Zira"];
      const preferredVoice = voices.find(v => 
        preferredNames.some(name => v.name.includes(name)) && v.lang.startsWith("en")
      );
      
      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
      utterance.rate = 1.05; // natural SoCal speaking pace
      utterance.pitch = 1.1;  // warm, friendly tone
      
      utterance.onend = () => {
        setIsSpeaking(false);
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utterance);
    } else {
      setIsSpeaking(false);
    }
  };

  // Main chat communication endpoint to talk with Chloe
  const submitChatToChloe = async (userInput: string) => {
    if (!userInput.trim() || isProcessing) return;
    
    // Add user question to history
    const updatedHistory = [...chatHistory, { role: "user" as const, text: userInput }];
    setChatHistory(updatedHistory);
    setIsProcessing(true);
    setTranscription("");
    
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userInput,
          history: updatedHistory.slice(-8), // send last 8 messages for context
          currentAppointment: currentBookingState
        })
      });

      if (!response.ok) {
        throw new Error("Bonds voice API failed to return response.");
      }

      const data = await response.json();
      
      if (data.note) {
        setSessionNote(data.note);
      } else {
        setSessionNote("");
      }

      // Add Chloe's friendly voice response
      setChatHistory(prev => [...prev, { role: "model" as const, text: data.reply }]);
      
      // Update dynamic parsed appointment slots showing Chloe's comprehension
      if (data.appointment) {
        const mergedBooking = {
          clientName: data.appointment.clientName || currentBookingState.clientName,
          defendantName: data.appointment.defendantName || currentBookingState.defendantName,
          jailLocation: data.appointment.jailLocation || currentBookingState.jailLocation,
          date: data.appointment.date || currentBookingState.date,
          time: data.appointment.time || currentBookingState.time,
          phone: data.appointment.phone || currentBookingState.phone,
          confirmed: data.appointment.confirmed ?? currentBookingState.confirmed
        };
        
        // Trigger sweet double-tone chime if appointment got newly completed/confirmed
        if (mergedBooking.confirmed && !currentBookingState.confirmed) {
          playInteractionSound("success");
        }
        
        setCurrentBookingState(mergedBooking);
      }

      // Load live schedule updates
      if (data.appointments) {
        setAppointments(data.appointments);
      } else {
        fetchAppointments();
      }

      // Voice vocalization trigger
      if (data.audio) {
        playPcmBase64(data.audio);
      } else {
        playSynthesisFallback(data.reply);
      }

    } catch (err: any) {
      console.error("Chat pipeline error:", err);
      const errReply = "Hey, sorry about that! I experienced a connection snag here in the DTLA office. But don't stress, I'm still ready to get you sorted! Try that once more.";
      setChatHistory(prev => [...prev, { role: "model" as const, text: errReply }]);
      playSynthesisFallback(errReply);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartVoiceRecord = () => {
    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      playInteractionSound("listening");
      setTranscription("Listening... Say e.g. 'Hey, I need to book a bonding appointment for tomorrow morning.'");
      lastActiveTextRef.current = "";
      recognitionRef.current?.start();
    }
  };

  const handleFreshReset = () => {
    setChatHistory([]);
    setCurrentBookingState({
      clientName: "",
      defendantName: "",
      jailLocation: "",
      date: "",
      time: "",
      phone: "",
      confirmed: false
    });
    setErrorMessage("");
    stopCurrentAudioPlayback();
    stopCurrentSpeechSynthesis();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans antialiased overflow-x-hidden selection:bg-amber-500/30 selection:text-amber-200">
      
      {/* 24/7 Red Sunset Hotline Banner */}
      <div className="bg-gradient-to-r from-amber-600 via-rose-600 to-amber-700 py-2.5 px-4 text-center text-xs font-semibold tracking-wider uppercase shadow-md flex items-center justify-center gap-2">
        <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
        <Phone className="w-3.5 h-3.5 inline" /> Los Angeles 24/7 Rapid Release hotline: <span className="underline font-bold text-white">(213) 555-0100</span> — Downtown LA Main Office
      </div>

      {/* Main Container */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 lg:p-8 flex flex-col gap-6">
        
        {/* Header Branding */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-rose-600 p-0.5 shadow-lg shadow-amber-500/10 flex items-center justify-center">
              <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Scale className="w-6 h-6 text-amber-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-amber-400 via-rose-400 to-amber-200 bg-clip-text text-transparent">
                  Sunset LA Bail Bonds
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                  <span className="w-1 h-1 rounded-full bg-emerald-400"></span> Fully Bonded
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Licensed California Bail Agents • Near Metropolitan & Twin Towers Jail
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-slate-900/50 p-2 rounded-xl border border-white/5 backdrop-blur-md">
            <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
            <div className="text-left">
              <p className="text-[11px] text-slate-400 font-medium">Headquarters</p>
              <p className="text-xs text-slate-200 font-bold">110 N Grand Ave, Los Angeles, CA</p>
            </div>
          </div>
        </header>

        {/* Informational Warning when on mock sandbox */}
        {sessionNote && (
          <div className="bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs rounded-xl p-3 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Sandbox Mode:</span> {sessionNote}. Live speech synthesized via browser API.
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs rounded-xl p-3 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Bento Grid Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Chloe's Voice Interface: 7 Columns */}
          <section className="lg:col-span-7 bg-slate-900/40 rounded-3xl border border-white/10 p-5 md:p-6 backdrop-blur-xl flex flex-col gap-6 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-3xl pointer-events-none"></div>

            {/* Agent Header Info */}
            <div className="flex items-center justify-between border-b border-white/5 pb-4">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-amber-400 to-rose-500 flex items-center justify-center text-slate-950 font-bold text-lg shadow-inner ring-4 ring-slate-950">
                    C
                  </div>
                  <span className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-slate-900 ${isSpeaking ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'}`}></span>
                </div>
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-1.5">
                    Chloe <span className="text-xs font-normal text-slate-400 font-mono tracking-wide">(Voice Assistant)</span>
                  </h2>
                  <p className="text-xs text-rose-400 flex items-center gap-1 font-medium">
                    <Sparkles className="w-3 h-3 text-amber-400" /> American SoCal Female Accent • Warm & Reassuring
                  </p>
                </div>
              </div>

              <div className="text-xs font-semibold px-2.5 py-1 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20">
                🎙️ Voice Only Active
              </div>
            </div>

            {/* Stage Visualizer & Big Talk Button */}
            <div className="flex flex-col items-center justify-center py-10 md:py-16 bg-slate-950/60 rounded-2xl border border-white/5 relative">
              
              {/* Dynamic Aura Ring */}
              <div className="relative flex items-center justify-center">
                <div className={`absolute rounded-full bg-gradient-to-tr from-amber-500 to-rose-600 opacity-25 blur-xl transition-all duration-700 ${isListening ? 'w-56 h-56 animate-pulse scale-110' : isSpeaking ? 'w-48 h-48 animate-ping' : 'w-40 h-40'}`}></div>
                
                {/* Visual Audio Wave Rings */}
                <div className={`absolute border border-amber-500/30 rounded-full transition-all duration-500 ${isListening ? 'w-44 h-44 animate-ping' : 'w-0 h-0 opacity-0'}`}></div>
                <div className={`absolute border border-rose-500/20 rounded-full transition-all duration-500 ${isSpeaking ? 'w-52 h-52 animate-pulse' : 'w-0 h-0 opacity-0'}`}></div>

                {/* Main Microphone Interaction Circle */}
                <button
                  onClick={handleStartVoiceRecord}
                  disabled={isProcessing}
                  className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center transition-all duration-350 shadow-2xl border ${
                    isListening 
                      ? "bg-gradient-to-tr from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 border-amber-300 scale-105" 
                      : isSpeaking 
                        ? "bg-gradient-to-tr from-rose-500 to-rose-600 text-white border-rose-400 cursor-pointer"
                        : "bg-gradient-to-tr from-slate-900 to-slate-800 hover:from-slate-850 hover:to-slate-755 text-amber-400 border-white/10 hover:border-amber-400 hover:scale-105"
                  } disabled:opacity-50`}
                  id="voice-agent-talk-btn"
                >
                  {isListening ? (
                    <>
                      <MicOff className="w-10 h-10 animate-bounce mb-1" />
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-slate-950">Listening</span>
                    </>
                  ) : isSpeaking ? (
                    <>
                      <Volume2 className="w-10 h-10 animate-pulse mb-1" />
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-white">Speaking</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-10 h-10 mb-1" />
                      <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-400">Tap to Talk</span>
                    </>
                  )}
                </button>
              </div>

              {/* Status & Subtitles Displays */}
              <div className="mt-8 text-center px-6 max-w-md">
                {isListening ? (
                  <p className="text-sm font-semibold text-amber-400 animate-pulse flex items-center justify-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span> Chloe is listening to your voice...
                  </p>
                ) : isSpeaking ? (
                  <p className="text-sm font-semibold text-rose-400 flex items-center justify-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse"></span> Friendly guidance playing...
                  </p>
                ) : isProcessing ? (
                  <p className="text-sm font-semibold text-slate-400 flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></span> Chloe is thinking...
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-slate-200">
                    Tap the button above and tell Chloe what happened.
                  </p>
                )}

                <p className="text-xs text-slate-400 mt-2">
                  "No typing required! Chloe hears your voice and processes your bail or scheduling request instantly."
                </p>

                {/* Subtitle transcription stream bubble */}
                {(transcription || chatHistory.length > 0) && (
                  <div className="mt-5 p-3 bg-slate-900/80 rounded-xl border border-white/5 text-slate-300 text-xs italic font-medium leading-relaxed shadow-inner">
                    "{transcription || (chatHistory[chatHistory.length - 1]?.role === "user" ? chatHistory[chatHistory.length - 1]?.text : chatHistory[chatHistory.length - 2]?.text) || "Ready for your call..."}"
                  </div>
                )}
              </div>
            </div>

            {/* Conversation Log & Reset */}
            {chatHistory.length > 0 && (
              <div className="flex justify-between items-center bg-slate-950/40 p-2.5 rounded-xl border border-white/5">
                <span className="text-[10px] font-semibold text-slate-400 font-mono">Conversation duration: {chatHistory.length} turns</span>
                <button 
                  onClick={handleFreshReset} 
                  className="text-[10px] text-slate-400 hover:text-rose-400 transition underline font-medium"
                >
                  Reset Active Workspace
                </button>
              </div>
            )}

          </section>

          {/* Booking Slots Tracker & Appointments List: 5 Columns */}
          <div className="lg:col-span-5 flex flex-col gap-6 w-full">
            
            {/* Live Parsing Slot Box (Chloe's comprehension grid) */}
            <section className="bg-slate-900/40 rounded-3xl border border-white/10 p-5 backdrop-blur-xl flex flex-col gap-4 shadow-xl">
              
              <div className="flex items-center justify-between border-b border-white/5 pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" /> Live Appointment Tracker
                </h3>
                {currentBookingState.confirmed ? (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" /> Confirmed
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1 shrink-0 animate-pulse">
                    <Clock3 className="w-3 h-3 text-amber-400" /> Active Listening
                  </span>
                )}
              </div>

              <div className="text-[11px] text-slate-400 mb-1 leading-relaxed">
                As you talk with Chloe, she automatically extracts the parameters in real time and submits the release request.
              </div>

              {/* Slots List */}
              <div className="flex flex-col gap-2.5">
                {[
                  { field: "caller", label: "Client Name", value: currentBookingState.clientName, placeholder: "Pending caller name..." },
                  { field: "defendant", label: "Defendant Name", value: currentBookingState.defendantName, placeholder: "Who is in custody?" },
                  { field: "jail", label: "Jail / Jail Facility", value: currentBookingState.jailLocation, placeholder: "Twin Towers / LAPD Metro / etc." },
                  { field: "date", label: "Preferred Date", value: currentBookingState.date, placeholder: "e.g. Tomorrow, Monday" },
                  { field: "time", label: "Preferred Time", value: currentBookingState.time, placeholder: "e.g. 10:00 AM, 4:00 PM" },
                  { field: "phone", label: "Contact Phone", value: currentBookingState.phone, placeholder: "Phone for notification alerts" }
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-white/5 text-xs">
                    <div className="flex items-center gap-2 font-medium text-slate-400">
                      {item.value ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <div className="w-3.5 h-3.5 rounded-full border border-slate-700 flex items-center justify-center text-[9px] text-slate-500 font-bold font-mono">?</div>
                      )}
                      <span>{item.label}</span>
                    </div>

                    <div className="text-right">
                      {item.value ? (
                        <span className="font-bold text-slate-200">{item.value}</span>
                      ) : (
                        <span className="text-slate-600 italic text-[11px]">{item.placeholder}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Status Reassuring Alert */}
              {currentBookingState.confirmed && (
                <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs rounded-xl p-3 flex gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Great! Your meeting has been confirmed by Chloe.</span> Our field agent near your designated LA jail courthouse was dispatched and will stand prepared.
                  </div>
                </div>
              )}

            </section>

            {/* List of Active Confirmed Appointments in Workspace Database */}
            <section className="bg-slate-900/40 rounded-3xl border border-white/10 p-5 backdrop-blur-xl flex flex-col gap-4 shadow-xl">
              
              <div className="flex items-center justify-between border-b border-white/5 pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-rose-400" /> Confirmed Office Schedule
                </h3>
                <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-white/5">
                  LA Division
                </span>
              </div>

              {appointments.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 italic">
                  No appointments currently confirmed. Talk with Chloe above to book yours.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {appointments.map((app) => (
                    <div key={app.id} className="p-3 bg-slate-950/80 rounded-xl border border-white/5 text-xs flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-400">{app.clientName}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {app.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-y-1 text-slate-400 text-[11px]">
                        <div className="flex items-center gap-1.5 font-medium">
                          <User className="w-3.5 h-3.5 text-rose-400 shrink-0" /> Det: <span className="text-slate-300 font-bold truncate max-w-[100px]">{app.defendantName}</span>
                        </div>
                        <div className="flex items-center gap-1.5 font-medium justify-end">
                          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" /> {app.time}
                        </div>
                        <div className="flex items-center gap-1.5 font-medium text-[10px]">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" /> <span className="truncate max-w-[120px]">{app.jailLocation}</span>
                        </div>
                        <div className="flex items-center gap-1.5 font-medium text-[10px] justify-end">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" /> {app.date}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </section>

          </div>

        </div>

        {/* DTLA Courthouse Reference Map Panel */}
        <section className="bg-slate-900/20 rounded-3xl border border-white/10 p-5 flex flex-col lg:flex-row gap-5 items-center justify-between">
          <div className="flex gap-3 items-start max-w-xl text-left">
            <MapPin className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="text-xs">
              <h4 className="font-bold text-white text-sm mb-1">Sunset LA Bail Office - Directly next from Grand Avenue Superior Court</h4>
              <p className="text-slate-400 leading-relaxed mb-2">
                We are strategically situated merely blocks from the <strong className="text-amber-400">Twin Towers Correctional Facility</strong>, <strong className="text-amber-400">LAPD Metropolitan Detention Center</strong> and courthouse. Our team operates 24 hours daily. Talking to Chloe establishes a digitized posting docket.
              </p>
              <div className="flex flex-wrap gap-2 text-[10px] text-slate-500">
                <span className="bg-slate-950 p-1.5 rounded">Clara Shortridge Foltz Courhouse (0.3 mi)</span>
                <span className="bg-slate-950 p-1.5 rounded">Twin Towers Jail (0.8 mi)</span>
                <span className="bg-slate-950 p-1.5 rounded">In-person consultations available 24/7/365</span>
              </div>
            </div>
          </div>

          {/* Premium Downtown LA Vector Grid Mock Map */}
          <div className="w-full lg:w-72 h-32 rounded-2xl bg-slate-950 border border-white/5 relative overflow-hidden flex items-center justify-center shrink-0">
            {/* Grid background lines */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:1.5rem_1.5rem] opacity-30"></div>
            
            {/* Yellow sunset glow in the middle representing Grand Ave office */}
            <div className="absolute w-12 h-12 bg-amber-500/20 rounded-full blur-xl animate-pulse"></div>

            {/* Custom stylized local map nodes */}
            <div className="relative text-[10px] font-mono text-slate-600 flex flex-col gap-2 items-center text-center">
              <span className="text-slate-400 text-[11px] font-bold tracking-wider uppercase border-b border-rose-500/20 pb-0.5">DOWNTOWN L.A. CORE</span>
              <div className="flex gap-2">
                <span className="bg-slate-900 px-1 rounded text-[8px] text-amber-500 border border-amber-500/20">📍 Grand Ave Hub</span>
                <span className="bg-slate-900 px-1 rounded text-[8px]">🏢 Twin Towers</span>
              </div>
            </div>
          </div>
        </section>

      </div>

      {/* Styled Footer */}
      <footer className="border-t border-white/5 py-6 bg-slate-950 text-center text-xs text-slate-500 flex flex-col md:flex-row items-center justify-between px-6 max-w-7xl w-full mx-auto gap-4 mt-auto">
        <p>© 2026 Sunset LA Bail Bonds Inc. All rights reserved. California License No. CA-9192931-B.</p>
        <div className="flex gap-4">
          <a href="#" className="hover:text-amber-400 transition">Privacy Statement</a>
          <a href="#" className="hover:text-amber-400 transition">Licensed Agent Disclosures</a>
        </div>
      </footer>

    </div>
  );
}
