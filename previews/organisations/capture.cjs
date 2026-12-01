// Screenshot the real Vue components with isolated sample data; never opens a user profile.
const { chromium } = require(
  process.env.LAUNCHCTL_PLAYWRIGHT_PATH ||
    "/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright",
);
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs/promises");
(async () => {
  const output = path.join(__dirname, "screenshots");
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAUNCHCTL_CHROME_PATH
      ? { executablePath: process.env.LAUNCHCTL_CHROME_PATH }
      : process.platform === "darwin"
        ? {
            executablePath:
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          }
        : {}),
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
      deviceScaleFactor: 1,
      colorScheme: "dark",
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http**/*", (route) => route.abort());
    await page.goto(
      pathToFileURL(path.join(__dirname, "dist/organisation-preview.html"))
        .href,
    );
    await page.getByRole("button", { name: /Switch organisation/ }).click();
    await page.getByText("Your organisations", { exact: true }).waitFor();
    await page.screenshot({
      path: path.join(output, "01-organisation-switcher.png"),
      animations: "disabled",
    });
    await page.getByRole("menuitem", { name: "New organisation" }).click();
    await page.getByRole("dialog").waitFor();
    await page.screenshot({
      path: path.join(output, "02-create-organisation.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Manage organisation", exact: true })
      .click();
    await page.locator("input[type=file]").waitFor({ state: "attached" });
    await page.screenshot({
      path: path.join(output, "03-organisation-settings.png"),
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await page.locator("input[type=email]").waitFor();
    await page.screenshot({
      path: path.join(output, "04-invite-member.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Billing", exact: true }).click();
    await page
      .getByText("Billing for Karthick Studio", { exact: true })
      .waitFor();
    await page.screenshot({
      path: path.join(output, "05-organisation-billing.png"),
      animations: "disabled",
    });
    await page.getByRole("tab", { name: "Organisation", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(output, "06-organisation-mobile.png"),
      animations: "disabled",
    });
    if (errors.length) throw Error(errors.join("\n"));
    console.log("Screenshots saved: " + output);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
