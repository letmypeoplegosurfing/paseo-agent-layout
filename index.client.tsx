import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Dimensions } from "react-native";
import { isActive, onActivity } from "./client/activity";
import { arrange } from "./client/arrange";
import { Guide, guideMessages } from "./client/guide";
import { activeRpc, commandsSubscription, resultRpc } from "./shared/layout";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "guide",
    title: guideMessages.message("guide"),
    icon: "BookOpen",
    Component: Guide,
  });
  const clientId = `${Date.now()}-${Math.random()}`;
  const reportActive = () => void client.rpc(activeRpc, { clientId }).catch(() => undefined);
  const stopCommands = client.subscribe(
    commandsSubscription,
    { clientId, active: isActive() },
    async ({ id, caller, command }) => {
      const { workspaceId } = caller;
      const workspace = client.paseo.workspaces.ref(workspaceId);
      const directory =
        workspace.directory ?? (await workspace.refresh().catch(() => null))?.workspaceDirectory;
      const layout = client.workspaceLayout(workspaceId);
      const { width, height } = Dimensions.get("window");
      const result = await arrange(layout, directory ?? null, caller, command, height > width);
      await client.rpc(resultRpc, { id, result }).catch(() => undefined);
    },
  );
  stopCommands.ready.catch((error) => console.error("[agent-layout]", error));
  const stopActivity = onActivity(reportActive);
  return () => {
    stopActivity();
    stopCommands();
  };
}
