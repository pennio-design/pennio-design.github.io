(function (global) {
  const scriptTag = document.currentScript;
  const baseUrl = new URL("./", scriptTag && scriptTag.src ? scriptTag.src : global.location.href);

  class PJScriptRunner {
    constructor(options = {}) {
      this.workerUrl = options.workerUrl || new URL("pj-script-worker.js", baseUrl);
      this.sceneAdapter = options.sceneAdapter || global.__PJScriptHost || null;
      this.onLog = options.onLog || function () {};
      this.onFilesReady = options.onFilesReady || function () {};
      this.onStateChange = options.onStateChange || function () {};
      this.worker = null;
      this.activeRunId = 0;
      this.state = "idle";
      this.destroyed = false;
    }

    spawnWorker() {
      if (this.destroyed) return;
      if (this.worker) this.worker.terminate();
      try {
        this.worker = new Worker(this.workerUrl, { type: "module" });
        this.worker.onmessage = event => this.handleMessage(event.data || {});
        this.worker.onerror = event => {
          if (this.worker) this.worker.terminate();
          this.worker = null;
          this.onLog("error", "Worker fault: " + (event.message || "Unknown worker error"));
          this.setState("idle");
        };
      } catch (error) {
        this.worker = null;
        this.onLog("error", "Could not start the JavaScript worker: " + (error.message || error));
        this.setState("idle");
      }
    }

    setState(state) {
      this.state = state;
      this.onStateChange(state);
    }

    run(code) {
      if (this.destroyed) throw new Error("This script runner has been destroyed.");
      if (typeof code !== "string" || !code.trim()) {
        this.onLog("warn", "Enter JavaScript before pressing Run.");
        return false;
      }
      if (this.state === "running" || this.state === "applying") this.stop();
      if (!this.worker) this.spawnWorker();
      if (!this.worker) return false;
      const runId = ++this.activeRunId;
      this.setState("running");
      this.worker.postMessage({ type: "RUN", runId, code });
      return true;
    }

    stop() {
      if (this.destroyed) return;
      const wasRunning = this.state === "running" || this.state === "applying";
      const hadWorker = !!this.worker;
      ++this.activeRunId;
      if (this.worker) this.worker.terminate();
      this.worker = null;
      if (this.sceneAdapter && this.sceneAdapter.isUndoTransactionOpen &&
          this.sceneAdapter.isUndoTransactionOpen()) {
        try { this.sceneAdapter.rollbackUndoTransaction(); }
        catch (error) { this.onLog("error", "Could not roll back stopped script: " + (error.message || error)); }
      }
      if (wasRunning) this.onLog("warn", "Script stopped; queued scene commands were discarded if they had not been applied.");
      this.setState("idle");
      if (hadWorker) this.spawnWorker();
    }

    handleMessage(data) {
      if (data.runId !== this.activeRunId) return;
      if (data.type === "LOG") {
        this.onLog(data.level || "info", String(data.message || ""));
        return;
      }
      if (data.type === "ERROR") {
        const where = data.line ? " (line " + data.line + (data.column ? ", column " + data.column : "") + ")" : "";
        this.onLog("error", (data.name || "Error") + where + ": " + (data.message || "Script failed."));
        this.setState("idle");
        return;
      }
      if (data.type !== "DONE") return;

      const commands = Array.isArray(data.commands) ? data.commands : [];
      try {
        if (commands.length) {
          if (!this.sceneAdapter) throw new Error("Scene scripting is unavailable in this workspace.");
          this.setState("applying");
          this.sceneAdapter.beginUndoTransaction("Run Script");
          try {
            commands.forEach(command => this.sceneAdapter.applyCommand(command));
            this.sceneAdapter.commitUndoTransaction();
          } catch (error) {
            if (this.sceneAdapter.isUndoTransactionOpen()) this.sceneAdapter.rollbackUndoTransaction();
            throw error;
          }
          this.onLog("info", "Applied " + commands.length + " scene command(s) in one undo step.");
        }
        const files = data.files && typeof data.files === "object" ? data.files : {};
        if (Object.keys(files).length) this.onFilesReady(files);
        this.setState("idle");
      } catch (error) {
        this.onLog("error", "Scene update failed: " + (error.message || error));
        this.setState("idle");
      }
    }

    async importFile(filename, content) {
      if (!this.sceneAdapter) throw new Error("Scene import is unavailable in this workspace.");
      if (!/\.obj$/i.test(String(filename))) throw new Error("Scene import currently supports OBJ files.");
      this.sceneAdapter.beginUndoTransaction("Import " + filename);
      try {
        this.sceneAdapter.importOBJ(String(filename), String(content));
        this.sceneAdapter.commitUndoTransaction();
        this.onLog("info", "Imported " + filename + " in one undo step.");
      } catch (error) {
        if (this.sceneAdapter.isUndoTransactionOpen()) this.sceneAdapter.rollbackUndoTransaction();
        this.onLog("error", "Import failed: " + (error.message || error));
        throw error;
      }
    }

    destroy() {
      this.destroyed = true;
      ++this.activeRunId;
      if (this.worker) this.worker.terminate();
      this.worker = null;
      this.setState("idle");
    }
  }

  global.PJScriptRunner = PJScriptRunner;
})(window);
