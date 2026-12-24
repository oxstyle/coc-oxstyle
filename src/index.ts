import { ExtensionContext } from "coc.nvim";
import { createActivate } from "./common";

const activateOxstyle = createActivate({
  name: "oxstyle",
  languages: ["css", "postcss", "scss", "less", "sass", "sugarss"],
});

export async function activate(context: ExtensionContext): Promise<void> {
  await activateOxstyle(context);
}
