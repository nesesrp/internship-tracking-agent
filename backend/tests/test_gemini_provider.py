"""Checks GeminiProvider's tool loop against real google-genai types, without network."""

from google.genai import types

from app.llm import ChatTurn, GeminiProvider, ToolSpec


# Helper: builds an answer like the ones Gemini sends.
def _response(*parts):
    return types.GenerateContentResponse(
        candidates=[types.Candidate(content=types.Content(role="model", parts=list(parts)))]
    )


# The result of a tool is sent back to the AI.
def test_tool_loop_sends_results_back(monkeypatch):
    provider = GeminiProvider(api_key="test-key", model="test-model")
    sent = []
    replies = iter(
        [
            _response(types.Part(function_call=types.FunctionCall(id="c1", name="application_stats", args={}))),
            _response(types.Part.from_text(text="You have 3 applications.")),
        ]
    )

    # Takes the place of the real Gemini request.
    def fake_generate(*, model, contents, config):
        sent.append(list(contents))
        assert config.automatic_function_calling.disable is True
        assert config.tools[0].function_declarations[0].name == "application_stats"
        return next(replies)

    monkeypatch.setattr(provider._client.models, "generate_content", fake_generate)

    executed = []

    # A simple tool for the test.
    def execute(name, args):
        executed.append((name, args))
        return {"total": 3}

    reply = provider.run(
        "system",
        [ChatTurn("user", "How many applications do I have?")],
        [ToolSpec("application_stats", "stats", {"type": "object", "properties": {}})],
        execute,
    )

    assert reply == "You have 3 applications."
    assert executed == [("application_stats", {})]
    second_call = sent[1]
    assert [c.role for c in second_call] == ["user", "model", "user"]
    fr = second_call[-1].parts[0].function_response
    assert fr.name == "application_stats" and fr.id == "c1" and fr.response == {"total": 3}


# The JSON format is sent with the request.
def test_generate_json_uses_schema(monkeypatch):
    provider = GeminiProvider(api_key="test-key", model="test-model")
    seen = {}

    # Returns a fixed JSON answer.
    def fake_generate(*, model, contents, config):
        seen["mime"] = config.response_mime_type
        seen["schema"] = config.response_json_schema
        return _response(types.Part.from_text(text='{"a": 1}'))

    monkeypatch.setattr(provider._client.models, "generate_content", fake_generate)
    schema = {"type": "object", "properties": {"a": {"type": "integer"}}}
    assert provider.generate_json("sys", "prompt", schema) == {"a": 1}
    assert seen == {"mime": "application/json", "schema": schema}


# If the main model is busy, the next model is tried.
def test_falls_back_when_model_overloaded(monkeypatch):
    from google.genai import errors

    provider = GeminiProvider(api_key="test-key", model="busy-model", fallbacks=["backup-model"])
    tried = []

    # The first model is busy, the second one answers.
    def fake_generate(*, model, contents, config):
        tried.append(model)
        if model == "busy-model":
            raise errors.ServerError(503, {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}})
        return _response(types.Part.from_text(text="hello"))

    monkeypatch.setattr(provider._client.models, "generate_content", fake_generate)
    assert provider.run("sys", [ChatTurn("user", "hi")], [], lambda n, a: {}) == "hello"
    assert tried == ["busy-model", "backup-model"]
