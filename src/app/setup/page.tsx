import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_NAME } from "@/lib/config";

export default function SetupIndexPage() {
  if (!process.env.SETUP_TOKEN) redirect("/setup/local");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-5">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>Setup link required</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This {APP_NAME} instance is protected by a SETUP_TOKEN. Open the setup link from your deployment
          notes — it looks like <code>/setup/&lt;your-token&gt;</code>.
        </CardContent>
      </Card>
    </main>
  );
}
