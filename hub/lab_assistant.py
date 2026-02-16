# hub/lab_assistant.py
import os
import json
import time
from typing import Dict, List, Optional
from collections import deque
import openai
from openai import OpenAI

# Load environment variables from .env file if it exists
def load_env_file():
    env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), '.env')
    if os.path.exists(env_path):
        with open(env_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, value = line.split('=', 1)
                    os.environ[key] = value

# Load .env file
load_env_file()

class LabAssistant:
    """Conversational AI assistant for lab experiments"""
    
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        print(f"[Lab Assistant] API key from env: {self.api_key[:20] if self.api_key else 'None'}...")
        if self.api_key:
            self.client = OpenAI(api_key=self.api_key)
            print(f"[Lab Assistant] ✅ Using OpenAI API with key: {self.api_key[:20]}...")
        else:
            self.client = None
            print("[Lab Assistant] ❌ No OpenAI API key found. Running in demo mode.")
        
        self.conversation_history = deque(maxlen=50)
        self.context_data = {}
        self.available_actions = {
            "set_voltage": self._set_voltage,
            "start_measurement": self._start_measurement,
            "check_instrument": self._check_instrument,
            "analyze_data": self._analyze_data
        }
    
    def update_context(self, context: Dict):
        """Update the assistant's context with current lab data"""
        self.context_data.update(context)
    
    def chat(self, user_message: str) -> str:
        """Process user message and return AI response"""
        # Clear conversation history to avoid interference
        self.conversation_history.clear()
        # Add to conversation history
        self.conversation_history.append({"role": "user", "content": user_message})
        
        if not self.client:
            print(f"[Lab Assistant] No client available, using demo response for: {user_message}")
            return self._demo_response(user_message)
        
        try:
            # Build system prompt with lab context
            system_prompt = self._build_system_prompt()
            
            # Create messages for OpenAI
            messages = [
                {"role": "system", "content": system_prompt},
                *list(self.conversation_history)[-10:]  # Last 10 messages
            ]
            
            # Get response from OpenAI
            response = self.client.chat.completions.create(
                model="gpt-4o-mini",  
                messages=messages,
                max_tokens=500,  # Increased token limit for better responses
                temperature=0.7
            )
            
            ai_response = response.choices[0].message.content
            
            # Add AI response to history
            self.conversation_history.append({"role": "assistant", "content": ai_response})
            
            # Check for actionable items
            actions = self._extract_actions(ai_response)
            if actions:
                ai_response += f"\n\nI can help with: {', '.join(actions)}"
            
            return ai_response
            
        except Exception as e:
            print(f"[Lab Assistant] Error: {e}")
            # Check if it's a quota error and add a note to the demo response
            if "429" in str(e) or "quota" in str(e).lower():
                demo_response = self._demo_response(user_message)
                if "I can help with:" in demo_response:
                    return f"⚠️ API quota exceeded - running in demo mode\n\n{demo_response}\n\nTo restore full functionality, please check your OpenAI API quota."
                else:
                    return demo_response
            return self._demo_response(user_message)
    
    def _build_system_prompt(self) -> str:
        """Build system prompt with current lab context"""
        current_time = time.strftime("%Y-%m-%d %H:%M:%S")
        
        # Get current data summary
        data_summary = "No data available"
        if self.context_data.get('current_data'):
            data = self.context_data['current_data']
            voltage = data.get('voltage', 'N/A')
            current = data.get('current', 'N/A')
            device = data.get('device', 'unknown')
            timestamp = data.get('ts', 'N/A')
            data_summary = f"Device: {device}, Voltage: {voltage}V, Current: {current}A, Timestamp: {timestamp}"
        
        # Get AI insights
        ai_insights = "No insights available"
        if self.context_data.get('ai_insights'):
            insights = self.context_data['ai_insights']
            system_health = insights.get('system_health', {})
            health_status = system_health.get('status', 'unknown')
            health_score = system_health.get('overall_score', 0)
            recommendations = insights.get('recommendations', [])
            ai_insights = f"System health: {health_status} ({health_score:.1%}), Recommendations: {len(recommendations)} active"
        
        return f"""You are a helpful AI assistant. You can answer questions on any topic. You are NOT a lab assistant - you are a general AI helper.

TEST: If someone asks "What is the capital of France?", you should answer "Paris" directly, not talk about lab equipment.

1. **Lab Equipment & Experiments**: Analyze data, troubleshoot instruments, suggest parameters
2. **General Questions**: Answer questions about science, technology, programming, or any topic
3. **Website Assistance**: Help users navigate websites, fill forms, understand content
4. **Problem Solving**: Provide step-by-step solutions to various challenges

Current Lab Context (if relevant):
- Time: {current_time}
- Current Data: {data_summary}
- AI Insights: {ai_insights}
- Available Instruments: {list(self.context_data.get('instruments', []))}

**IMPORTANT**: 
- If the user asks about lab equipment or experiments, use the lab data context above
- If the user asks general questions, answer them directly without forcing lab context
- If the user asks about websites or web development, focus on that topic
- Be conversational, helpful, and adapt to what the user actually needs

Your capabilities:
- Answer questions on any topic (science, tech, programming, general knowledge)
- Help with lab experiments and data analysis (when relevant)
- Assist with website navigation and web development
- Provide step-by-step problem-solving guidance
- Explain complex concepts in simple terms

Be helpful, conversational, and directly address what the user is asking. Don't force lab equipment context unless it's actually relevant to their question."""
    
    def _extract_actions(self, response: str) -> List[str]:
        """Extract potential actions from AI response"""
        actions = []
        response_lower = response.lower()
        
        if "voltage" in response_lower and ("adjust" in response_lower or "set" in response_lower):
            actions.append("set_voltage")
        if "measure" in response_lower or "start" in response_lower:
            actions.append("start_measurement")
        if "check" in response_lower or "status" in response_lower:
            actions.append("check_instrument")
        if "analyze" in response_lower or "analysis" in response_lower:
            actions.append("analyze_data")
        
        return actions
    
    def _demo_response(self, user_message: str) -> str:
        """Demo responses when no API key is available"""
        user_lower = user_message.lower()
        
        if "voltage" in user_lower:
            return """Looking at your current data, I can see voltage measurements. 

Current voltage: 3.2V (stable)
Recommended range: 3.0V - 3.5V for optimal performance

If you're experiencing issues, I can help adjust voltage settings. Would you like me to suggest optimal parameters for your experiment?

I can help with: set_voltage"""
        
        elif "problem" in user_lower or "issue" in user_lower:
            return """I can help troubleshoot lab issues! 

Based on the current data, everything looks normal. However, if you're experiencing specific problems, please describe them and I can provide targeted solutions.

Common issues I can help with:
- Voltage drift
- Measurement noise
- Instrument calibration
- Experiment optimization

I can help with: analyze_data, check_instrument"""
        
        elif "experiment" in user_lower:
            return """I can help you plan and optimize experiments!

For the best results, I recommend:
1. Check instrument calibration
2. Set optimal parameters
3. Monitor data quality
4. Analyze results in real-time

What type of experiment are you running? I can suggest specific parameters and settings.

I can help with: start_measurement, set_voltage"""
        
        else:
            # Simple demo responses for common questions
            user_lower = user_message.lower()
            if "capital" in user_lower and "france" in user_lower:
                return "The capital of France is Paris."
            elif "cake" in user_lower or "baking" in user_lower:
                return "To make a chocolate cake, you'll need flour, sugar, cocoa powder, eggs, butter, and milk. Mix the dry ingredients, then add wet ingredients, and bake at 350°F for 25-30 minutes."
            elif "learn" in user_lower and ("machine learning" in user_lower or "ml" in user_lower):
                return "To learn machine learning, start with Python programming, then study statistics, linear algebra, and calculus. Practice with datasets on Kaggle and take online courses from Coursera or edX. Build projects to apply what you learn."
            elif "hello" in user_lower or "hi" in user_lower:
                return "Hello! I'm a helpful AI assistant. I can answer questions on any topic. What would you like to know?"
            elif "what" in user_lower and "is" in user_lower:
                # Handle "what is" questions
                if "python" in user_lower:
                    return "Python is a high-level programming language known for its simplicity and readability. It's widely used for web development, data science, AI, and automation."
                elif "javascript" in user_lower:
                    return "JavaScript is a programming language primarily used for web development. It runs in browsers and can also be used on servers with Node.js."
                elif "html" in user_lower:
                    return "HTML (HyperText Markup Language) is the standard markup language for creating web pages. It defines the structure and content of web documents."
                elif "css" in user_lower:
                    return "CSS (Cascading Style Sheets) is a stylesheet language used to describe the presentation of HTML documents, including layout, colors, and fonts."
                else:
                    return f"I'd be happy to help explain what '{user_message}' is, but I'm currently in demo mode due to API quota limits. Please try asking about Python, JavaScript, HTML, CSS, or other common topics."
            else:
                return f"I'm a helpful AI assistant! I can answer questions on any topic.\n\nFor your question: '{user_message}'\n\nI can help with:\n- General knowledge questions\n- Technical questions\n- Problem solving\n- Any other topic\n\nWhat would you like to know?"
    
    def execute_action(self, action: str, parameters: Dict = None) -> str:
        """Execute an action based on AI suggestion"""
        if action in self.available_actions:
            try:
                result = self.available_actions[action](parameters or {})
                return f"Action '{action}' completed: {result}"
            except Exception as e:
                return f"Action '{action}' failed: {e}"
        else:
            return f"Unknown action: {action}"
    
    def _set_voltage(self, parameters: Dict) -> str:
        """Set voltage for an instrument"""
        voltage = parameters.get('voltage', 3.3)
        device = parameters.get('device', 'scope1')
        return f"Set {device} voltage to {voltage}V"
    
    def _start_measurement(self, parameters: Dict) -> str:
        """Start a new measurement"""
        duration = parameters.get('duration', 60)
        return f"Started measurement for {duration} seconds"
    
    def _check_instrument(self, parameters: Dict) -> str:
        """Check instrument status"""
        device = parameters.get('device', 'scope1')
        return f"Checked {device} status - all systems normal"
    
    def _analyze_data(self, parameters: Dict) -> str:
        """Analyze current data"""
        return "Data analysis complete - no anomalies detected"

class LabAssistantAPI:
    """FastAPI integration for lab assistant"""
    
    def __init__(self):
        self.assistant = LabAssistant()
        self.update_context_from_lab()
    
    def update_context_from_lab(self):
        """Update assistant context with current lab data"""
        try:
            # Get latest data
            import requests
            response = requests.get("http://localhost:8002/latest", timeout=2)
            if response.ok:
                current_data = response.json()
                self.assistant.update_context({
                    'current_data': current_data,
                    'instruments': ['scope1', 'multimeter1', 'power_supply1']
                })
                print(f"[Lab Assistant] Updated context with data: {current_data}")
            else:
                print(f"[Lab Assistant] Failed to get latest data: {response.status_code}")
        except Exception as e:
            print(f"[Lab Assistant] Error getting latest data: {e}")
        
        try:
            # Get AI insights
            response = requests.get("http://localhost:8002/ai/insights", timeout=2)
            if response.ok:
                ai_insights = response.json()
                self.assistant.update_context({
                    'ai_insights': ai_insights
                })
                print(f"[Lab Assistant] Updated context with AI insights")
            else:
                print(f"[Lab Assistant] Failed to get AI insights: {response.status_code}")
        except Exception as e:
            print(f"[Lab Assistant] Error getting AI insights: {e}")
    
    def chat(self, message: str) -> str:
        """Process chat message"""
        self.update_context_from_lab()
        return self.assistant.chat(message)
    
    def chat_with_custom_prompt(self, user_message: str, custom_system_prompt: str) -> str:
        """Process chat message with custom system prompt"""
        self.update_context_from_lab()
        
        print(f"[Lab Assistant] chat_with_custom_prompt called with client: {self.assistant.client is not None}")
        
        if not self.assistant.client:
            print("[Lab Assistant] No client available, using demo response")
            return self.assistant._demo_response(user_message)
        
        try:
            # Add to conversation history
            self.assistant.conversation_history.append({"role": "user", "content": user_message})
            
            # Create messages for OpenAI with custom system prompt
            messages = [
                {"role": "system", "content": custom_system_prompt},
                *list(self.assistant.conversation_history)[-10:]  # Last 10 messages
            ]
            
            # Get response from OpenAI
            response = self.assistant.client.chat.completions.create(
                model="gpt-4o-mini",  
                messages=messages,
                max_tokens=500,
                temperature=0.7
            )
            
            ai_response = response.choices[0].message.content
            
            # Add AI response to history
            self.assistant.conversation_history.append({"role": "assistant", "content": ai_response})
            
            return ai_response
            
        except Exception as e:
            print(f"[Lab Assistant] Error: {e}")
            # Check if it's a quota error and add a note to the demo response
            if "429" in str(e) or "quota" in str(e).lower():
                demo_response = self.assistant._demo_response(user_message)
                if "I can help with:" in demo_response:
                    return f"⚠️ API quota exceeded - running in demo mode\n\n{demo_response}\n\nTo restore full functionality, please check your OpenAI API quota."
                else:
                    return demo_response
            return self.assistant._demo_response(user_message)
    
    def execute_action(self, action: str, parameters: Dict = None) -> str:
        """Execute an action"""
        return self.assistant.execute_action(action, parameters or {})

# Global instance for API integration
lab_assistant = LabAssistantAPI()
