import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui-bits";
import { getDb, q } from "@/lib/db";
import { CAMPAIGN_TYPES } from "@/lib/campaign-types";
import { createTemplateAction, deleteTemplateAction, seedPackAction } from "./actions";

export default async function TemplatesPage() {
  const db = await getDb();
  const templates = await q<{ id: string; name: string; campaign_type: string; subject: string; body: string; is_builtin: number }>(
    db,
    "SELECT * FROM templates ORDER BY is_builtin DESC, name",
  );
  return (
    <div>
      <PageHeader title="Templates" description="The built-in pack ships with the product; your own templates sit alongside it.">
        <form action={seedPackAction}>
          <Button type="submit" variant="outline">Restore built-in pack</Button>
        </form>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {templates.length === 0 && (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No templates yet — restore the built-in pack or write your own.
              </CardContent>
            </Card>
          )}
          {templates.map((t) => (
            <Card key={t.id}>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">{t.name}</CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{t.campaign_type}</Badge>
                  {t.is_builtin ? <Badge variant="secondary">built-in</Badge> : null}
                  {!t.is_builtin && (
                    <form action={deleteTemplateAction.bind(null, t.id)}>
                      <Button type="submit" variant="ghost" size="sm">Delete</Button>
                    </form>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <p className="mb-2 text-sm font-medium">{t.subject}</p>
                <pre className="whitespace-pre-wrap font-sans text-sm text-muted-foreground">{t.body}</pre>
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">New template</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createTemplateAction} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campaignType">Campaign type</Label>
                <select id="campaignType" name="campaignType" className="w-full rounded-md border bg-background px-2 py-2 text-sm">
                  {CAMPAIGN_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="subject">Subject</Label>
                <Input id="subject" name="subject" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="body">Body</Label>
                <Textarea id="body" name="body" rows={10} />
              </div>
              <Button type="submit" size="sm">Save template</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
