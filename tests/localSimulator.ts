import { createServer } from "node:http";
import { once } from "node:events";
import sharp from "sharp";

export async function simulator() {
  const combo = (key: string, name: string) => ({
    input: { required: { [key]: [[name + ".safetensors"]] } },
  });
  const info: Record<string, unknown> = {
    UNETLoader: combo("unet_name", "flux-2-klein-4b-fp8"),
    CLIPLoader: combo("clip_name", "qwen_3_4b"),
    VAELoader: combo("vae_name", "flux2-vae"),
  };
  for (const key of "CLIPTextEncode ConditioningZeroOut LoadImage VAEEncode ReferenceLatent CFGGuider RandomNoise KSamplerSelect Flux2Scheduler EmptyFlux2LatentImage SamplerCustomAdvanced VAEDecode SaveImage".split(
    " ",
  ))
    info[key] = {};
  const state = {
    info,
    uploads: [] as string[],
    posts: [] as any[],
    cancel: "",
    phase: "queued",
  };
  const server = createServer(async (req, res) => {
    const url = req.url!;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("latin1");
    const job = state.posts.at(-1);
    const id = job?.prompt_id;
    const send = (data: unknown) => res.end(JSON.stringify(data));
    if (url === "/object_info") return send(info);
    if (url === "/upload/image") {
      const name = body.match(/filename="([^"]+)"/)?.[1]!;
      state.uploads.push(name);
      return send({ name, subfolder: "", type: "input" });
    }
    if (url === "/prompt") {
      const payload = JSON.parse(body);
      state.posts.push(payload);
      if (state.phase === "lost") return req.socket.destroy();
      if (state.phase === "reject") res.statusCode = 400;
      return send({ prompt_id: payload.prompt_id });
    }
    if (url === "/queue")
      return send({
        queue_pending: state.phase === "queued" ? [[1, id]] : [],
        queue_running: state.phase === "rendering" ? [[1, id]] : [],
      });
    if (url === "/api/jobs/" + id + "/cancel") {
      state.cancel = id;
      return send({ cancelled: true });
    }
    if (url === "/history/" + id) {
      if (state.phase === "failed")
        return send({
          [id]: { status: { completed: false, status_str: "error" } },
        });
      if (state.phase !== "done") return send({});
      return send({
        [id]: {
          status: { completed: true },
          outputs: {
            13: {
              images: [
                {
                  filename: "Framekeep_" + id + "_00001_.png",
                  type: "output",
                  subfolder: "",
                },
              ],
            },
          },
        },
      });
    }
    if (url.startsWith("/view?")) {
      const { width, height } = job.prompt["10"].inputs;
      return res.end(
        await sharp({
          create: { width, height, channels: 4, background: "blue" },
        })
          .png()
          .toBuffer(),
      );
    }
    res.statusCode = 404;
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error();
  return {
    state,
    port: addr.port,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
