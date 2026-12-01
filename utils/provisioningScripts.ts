export interface ProvisioningScript {
  script_id?: string;
  name?: string;
  run_as?: "root" | "local";
  content?: string;
}

export function validProvisioningScripts(
  scripts: ProvisioningScript[],
): boolean {
  return (
    scripts.length <= 20 &&
    scripts.every((script) => {
      const saved = !!script.script_id?.trim();
      const inline = !!script.content?.trim();
      return saved !== inline && (!inline || !!script.name?.trim());
    })
  );
}
