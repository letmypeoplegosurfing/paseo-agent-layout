import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { Apps } from "./server/apps";
import { guidance, layoutTools, runTool } from "./server/tools";
import { activeRpc, commandsSubscription, resultRpc } from "./shared/layout";

export default function contribute(server: PluginServerContext) {
  const apps = new Apps();
  server.handle(commandsSubscription, ({ clientId, active }, { push }) =>
    apps.add(clientId, active, push),
  );
  server.handle(resultRpc, ({ id, result }) => {
    apps.settle(id, result);
    return {};
  });
  server.handle(activeRpc, ({ clientId }) => {
    apps.markActive(clientId);
    return {};
  });

  const agentTools = layoutTools.map((tool) =>
    defineAgentTool({
      name: tool.name,
      description: tool.description,
      input: tool.input,
      async execute(input, { agent, paseo }) {
        if (!agent.workspaceId) throw new Error("This agent is not in a workspace.");
        const { workspaceId, id: agentId, cwd } = agent;
        const workspace = await paseo.workspaces.ref(workspaceId).refresh().catch(() => null);
        const caller = { workspaceId, agentId, cwd, root: workspace?.workspaceDirectory ?? null };
        return { text: await runTool(apps, tool, input, caller) };
      },
    }),
  );
  server.addHook("agent.open.before", async ({ request }) => {
    if (request.background || !request.capabilities.tools) return undefined;
    return {
      ...request,
      tools: [...request.tools, ...agentTools],
      ...(request.capabilities.appendSystemPrompt && {
        appendSystemPrompt: [...(request.appendSystemPrompt ?? []), guidance],
      }),
    };
  });

  return () => {};
}
