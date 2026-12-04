# infyOutreach TypeScript SDK
Zero-dependency client for your own infyOutreach instance.
```ts
import { InfyOutreach } from "./src/index";
const client = new InfyOutreach("https://your-instance.example", "infy_…");
await client.campaigns();
await client.mcpCall("list_contacts", { query: "blog" });
```
Create an API key in Settings → API Keys. No usage limits are imposed by the SDK or the instance.
