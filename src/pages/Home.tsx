import Hyperspeed from "@/components/Hyperspeed";
import { Button } from "@/components/ui/button";
import { useState, useEffect, useRef } from "react";

const Home = () => {
  const [chatMode] = useState(false);
  const [messages, setMessages] = useState<{
    text: string;
    sender: "user" | "ai";
  }[]>([]); // Store chat messages
  const [input, setInput] = useState(""); // Chat input
  const messagesEndRef = useRef(null); // Ref for scrolling to bottom
  // full page load: a page can boot only one WebContainer, so each project gets a fresh page
  const go = (path: string) => window.location.assign(import.meta.env.BASE_URL.replace(/\/$/, '') + path);
  const [prompt, setPrompt] = useState("");
  // The prompt opens the editor on the starter project and goes to the agent as its first message
  const start = () => prompt.trim() && go(`/agent/starter?prompt=${encodeURIComponent(prompt.trim())}`);
  // "owner/repo" or a github.com URL opens that public repo in the editor
  const [repoInput, setRepoInput] = useState("");
  const repoMatch = repoInput.trim().replace(/^https?:\/\/(www\.)?github\.com\//, "").replace(/\.git$|\/$/g, "").match(/^([\w.-]+)\/([\w.-]+)/);
  const openRepo = () => repoMatch && go(`/agent/${repoMatch[1]}/${repoMatch[2]}${prompt.trim() ? `?prompt=${encodeURIComponent(prompt.trim())}` : ""}`);

  // Scroll to bottom of chat when messages change
  useEffect(() => {
    (messagesEndRef.current as unknown as HTMLDivElement)?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Handle sending a message
  const handleSendMessage = () => {
    if (input.trim()) {
      setMessages([...messages, { text: input, sender: "user" }]);
      setInput("");
      // Placeholder for AI response integration
      // Example: Call Halley Vertex AI API
      // setMessages([...messages, { text: input, sender: "user" }, { text: "AI response", sender: "ai" }]);
    }
  };

  return (
    <div className="h-full flex flex-col bg-black text-white">
      <Hyperspeed
        effectOptions={{
          onSpeedUp: () => { },
          onSlowDown: () => { },
          distortion: "turbulentDistortion",
          length: 400,
          roadWidth: 10,
          islandWidth: 2,
          lanesPerRoad: 4,
          fov: 90,
          fovSpeedUp: 150,
          speedUp: 2,
          carLightsFade: 0.4,
          totalSideLightSticks: 20,
          lightPairsPerRoadWay: 40,
          shoulderLinesWidthPercentage: 0.05,
          brokenLinesWidthPercentage: 0.1,
          brokenLinesLengthPercentage: 0.5,
          lightStickWidth: [0.12, 0.5],
          lightStickHeight: [1.3, 1.7],
          movingAwaySpeed: [60, 80],
          movingCloserSpeed: [-120, -160],
          carLightsLength: [400 * 0.03, 400 * 0.2],
          carLightsRadius: [0.05, 0.14],
          carWidthPercentage: [0.3, 0.5],
          carShiftX: [-0.8, 0.8],
          carFloorSeparation: [0, 5],
          colors: {
            roadColor: 0x080808,
            islandColor: 0x0a0a0a,
            background: 0x000000,
            shoulderLines: 0xFFFFFF,
            brokenLines: 0xFFFFFF,
            leftCars: [0xD856BF, 0x6750A2, 0xC247AC],
            rightCars: [0x03B3C3, 0x0E5EA5, 0x324555],
            sticks: 0x03B3C3,
          },
        }}
      />

      <header className="px-6 py-6 flex justify-between items-center ">
        <div className="flex items-center">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="mr-2"
          >
            <path
              d="M12 2L2 7L12 12L22 7L12 2Z"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M2 17L12 22L22 17"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M2 12L12 17L22 12"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="font-mono font-bold tracking-tighter">Halley Vertex</span>
        </div>

        <div className="flex space-x-2">
          <a href="https://github.com/Aayushchouhan24/ai-coder-agent" target="_blank" rel="noreferrer">
            <Button variant="ghost" className="text-gray-300 hover:text-white transition-colors">GitHub</Button>
          </a>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 text-center max-w-6xl mx-auto w-full">
        <h1 className="text-6xl z-30 md:text-7xl font-helvetica font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-white to-gray-300">
          Launch your Next Startup
        </h1>
        <p className="text-xl z-30 mb-12 text-gray-300">Build real, working software just by describing it</p>

        <div className="relative w-full max-w-3xl mx-auto">
          {chatMode ? (
            <div className="flex flex-col border border-gray-700 rounded-lg backdrop-blur-2xl shadow-lg h-96">
              <div className="flex-1 p-4 overflow-y-auto">
                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={`mb-2 flex ${message.sender === "user" ? "justify-end" : "justify-start"
                      }`}
                  >
                    <div
                      className={`max-w-xs p-2 shadow-2xl backdrop-blur-4xl border shadow-cyan-500/30 rounded ${message.sender === "user"
                          ? "bg-gradient-to-r from-pink-500/12 to-blue-500/12 text-white "
                          : "bg-gradient-to-r from-blue-500/12 to-blue-pink/12 text-white "
                        }`}
                    >
                      {message.text}
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
              <div className="flex items-center p-2 border-t border-gray-700">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Type your message..."
                  className="flex-1 bg-transparent border-none focus:outline-none text-white p-2"
                  onKeyPress={(e) => e.key === "Enter" && handleSendMessage()}
                  aria-label="Chat input"
                />
                <button
                  onClick={handleSendMessage}
                  className="p-2 text-gray-400 hover:text-white bg-gray-800 rounded-md transition-colors"
                  aria-label="Send message"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M7 17l9.2-9.2M17 17V7H7" />
                  </svg>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center border border-gray-700 rounded-lg backdrop-blur-2xl shadow-lg">
              <div className="flex-1 px-2 pt-4">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); start(); } }}
                  placeholder="Ask the agent to build something, e.g. a todo app with a dark theme…"
                  className="w-full bg-transparent border-none focus:outline-none text-white p-2 resize-none overflow-hidden leading-relaxed"
                  rows={4}
                />
                <div className="flex justify-end mb-2">
                  <button
                    className="p-2 text-gray-400 hover:text-white ml-1 bg-gray-800 rounded-md transition-colors"
                    aria-label="Submit prompt"
                    onClick={start}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M7 17l9.2-9.2M17 17V7H7" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          )}
          <div className="absolute -bottom-6 left-0 right-0 flex justify-center">
            <div className="text-xs text-gray-500">Runs in your browser. Bring your own AI key (Groq and Gemini are free).</div>
          </div>
        </div>

        <div className="relative z-30 w-full max-w-3xl mx-auto mt-14 flex flex-col sm:flex-row gap-2">
          <input
            value={repoInput}
            onChange={(e) => setRepoInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") openRepo(); }}
            placeholder="…or open a public GitHub repo: owner/repo or its URL"
            aria-label="GitHub repository"
            className="flex-1 bg-black/40 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-500 backdrop-blur-2xl"
          />
          <Button onClick={openRepo} disabled={!repoMatch} className="h-auto py-3">Open repo</Button>
        </div>
      </main>

      <footer className="py-6 px-6 border-t border-gray-800 mt-20 text-center text-sm text-gray-500">
        Halley Vertex: an AI coding agent on WebContainers. Projects run inside your browser; your AI key is kept there and sent only to the AI provider you pick.
      </footer>
    </div>
  );
};

export default Home;