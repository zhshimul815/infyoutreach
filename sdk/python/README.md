# infyOutreach Python SDK
Stdlib-only client for your own infyOutreach instance.
```python
from infyoutreach import InfyOutreach
c = InfyOutreach("https://your-instance.example", "infy_…")
print(c.campaigns())
print(c.mcp_call("list_contacts", query="blog"))
```
