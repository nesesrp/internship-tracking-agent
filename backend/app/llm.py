"""LLM provider layer.

The rest of the app only knows `LLMProvider.run(...)`: tools are described with
plain JSON Schema and executed by our own code. Swapping Gemini for another
provider means writing one new class here.
"""

import logging
from dataclasses import dataclass
from typing import Any, Callable, Literal, Protocol

from app.config import settings

# Writes warnings to the server log.
logger = logging.getLogger(__name__)


# Describes one tool to the AI: its name, what it does and its inputs.
@dataclass
class ToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]  # JSON Schema of the arguments


# One message in the chat.
@dataclass
class ChatTurn:
    role: Literal["user", "assistant"]
    content: str


# Type of the function that runs a tool: takes a name and inputs, returns a result.
ToolExecutor = Callable[[str, dict[str, Any]], dict[str, Any]]


# Our own error: the AI cannot answer. main.py turns it into error 503.
class LLMUnavailable(Exception):
    """The assistant cannot answer right now (no key, quota, network...)."""


# The two functions every AI model must have. The rest of the app knows only these.
class LLMProvider(Protocol):
    # Function 1: chat with tools.
    def run(
        self,
        system: str,
        history: list[ChatTurn],
        tools: list[ToolSpec],
        execute_tool: ToolExecutor,
    ) -> str: ...

    # Function 2: one answer in JSON format.
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> dict[str, Any]:
        """One-shot generation whose output must match the given JSON Schema."""
        ...


# The Gemini version of the interface above.
class GeminiProvider:
    # The AI can ask for tools at most 6 times, so the loop always ends.
    MAX_TOOL_ROUNDS = 6

    # Server errors: try the next model when one of these comes.
    RETRYABLE = {500, 503, 504}

    # Prepares the connection to Gemini with the key and the model names.
    def __init__(self, api_key: str, model: str, timeout_seconds: int = 30, fallbacks: list[str] | None = None):
        from google import genai
        from google.genai import types

        self._types = types
        self._client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=timeout_seconds * 1000)
        )
        # The main model first, then the fallback models.
        self._models = [model] + [m for m in (fallbacks or []) if m and m != model]

    # Sends the request. If a model is busy, it tries the next one.
    def _generate(self, contents, config):
        """Call the first model that answers; move on when one is overloaded."""
        from google.genai import errors

        last_error: Exception | None = None
        for model in self._models:
            try:
                return self._client.models.generate_content(model=model, contents=contents, config=config)
            except errors.APIError as e:
                if getattr(e, "code", None) not in self.RETRYABLE:
                    raise
                logger.warning("Model %s unavailable (%s), trying the next one", model, e.code)
                last_error = e
        raise last_error  # type: ignore[misc]

    # Chat with tools: ask the AI, run the tool it wants, send the result back, repeat.
    def run(self, system, history, tools, execute_tool) -> str:
        from google.genai import errors

        types = self._types
        # Turn our chat messages into the format of Gemini.
        contents = [
            types.Content(
                role="user" if turn.role == "user" else "model",
                parts=[types.Part.from_text(text=turn.content)],
            )
            for turn in history
        ]
        config = types.GenerateContentConfig(
            system_instruction=system,
            tools=[
                types.Tool(
                    function_declarations=[
                        types.FunctionDeclaration(
                            name=t.name, description=t.description, parameters_json_schema=t.parameters
                        )
                        for t in tools
                    ]
                )
            ],
            # we run the tools ourselves, scoped to the logged-in user
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )

        try:
            # The tool loop.
            for _ in range(self.MAX_TOOL_ROUNDS):
                response = self._generate(contents, config)
                calls = response.function_calls
                # No tool is needed: the answer is ready.
                if not calls:
                    return (response.text or "").strip()

                # keep the model's turn as-is (it may carry thought signatures)
                contents.append(response.candidates[0].content)
                contents.append(
                    types.Content(
                        role="user",
                        parts=[
                            # Our code runs the tool here. The AI only says which tool it wants.
                            types.Part.from_function_response(
                                name=call.name,
                                response=execute_tool(call.name, dict(call.args or {})),
                                id=call.id,
                            )
                            for call in calls
                        ],
                    )
                )
        except errors.APIError as e:
            logger.warning("Gemini API error: %s", e)
            # 429 means too many requests in a short time.
            if getattr(e, "code", None) == 429:
                raise LLMUnavailable("The assistant is busy (rate limit). Try again in a minute.") from e
            raise LLMUnavailable("The assistant is temporarily unavailable.") from e
        except Exception as e:  # network errors, timeouts
            logger.warning("LLM call failed: %s", e)
            raise LLMUnavailable("The assistant is temporarily unavailable.") from e

        return "Sorry, I couldn't finish that request. Could you ask in a simpler way?"

    # One question, one answer in a fixed JSON format. Used for interview prep and CV.
    def generate_json(self, system, prompt, schema) -> dict[str, Any]:
        import json

        from google.genai import errors

        config = self._types.GenerateContentConfig(
            system_instruction=system,
            response_mime_type="application/json",
            response_json_schema=schema,
        )
        try:
            response = self._generate(prompt, config)
            # Turn the text of the AI into a Python dictionary.
            return json.loads(response.text or "")
        except errors.APIError as e:
            logger.warning("Gemini API error: %s", e)
            if getattr(e, "code", None) == 429:
                raise LLMUnavailable("The assistant is busy (rate limit). Try again in a minute.") from e
            raise LLMUnavailable("The assistant is temporarily unavailable.") from e
        except json.JSONDecodeError as e:
            raise LLMUnavailable("The AI returned an unexpected answer. Please try again.") from e
        except Exception as e:
            logger.warning("LLM call failed: %s", e)
            raise LLMUnavailable("The assistant is temporarily unavailable.") from e


# Gives the AI model to the endpoints. The tests replace it with a fake one.
def get_llm() -> LLMProvider:
    """FastAPI dependency. Tests override it with a fake provider."""
    if not settings.gemini_api_key:
        raise LLMUnavailable("The AI assistant is not configured (GEMINI_API_KEY is missing).")
    return GeminiProvider(
        settings.gemini_api_key,
        settings.gemini_model,
        settings.llm_timeout_seconds,
        fallbacks=[m.strip() for m in settings.gemini_fallback_models.split(",")],
    )
