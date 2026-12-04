// Name: Local Gemini Nano AI
// ID: localgemininano
// Description: Free, offline, on-device AI powered by Chrome's built-in Gemini Nano (LanguageModel API).
// By: Custom Extension
// License: MIT

(function (Scratch) {
  'use strict';

  if (!Scratch.extensions.unsandboxed) {
    throw new Error('Local Gemini Nano AI must be run as an unsandboxed extension.');
  }

  const MODEL_OPTIONS = {
    expectedInputs: [{ type: 'text', languages: ['en'] }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }]
  };

  class LocalGeminiNanoExtension {
    constructor() {
      this.session = null;
      this.systemPrompt = 'You are a helpful, concise game assistant.';
      this.temperature = 0.8;
      this.topK = 40;
      this.lastResponse = '';
      this.lastError = '';
      this.isBusy = false;
      this.downloadProgress = 0;
    }

    getInfo() {
      return {
        id: 'localgemininano',
        name: 'Gemini Nano (Local AI)',
        color1: '#1A73E8',
        color2: '#1557B0',
        color3: '#0D47A1',
        blocks: [
          {
            opcode: 'isApiSupported',
            blockType: Scratch.BlockType.BOOLEAN,
            text: 'is Gemini Nano supported by browser?'
          },
          {
            opcode: 'getAvailability',
            blockType: Scratch.BlockType.REPORTER,
            text: 'AI model availability status'
          },
          {
            opcode: 'getDownloadProgress',
            blockType: Scratch.BlockType.REPORTER,
            text: 'model download progress %'
          },
          '---',
          {
            opcode: 'setSystemPrompt',
            blockType: Scratch.BlockType.COMMAND,
            text: 'set AI system prompt to [PROMPT]',
            arguments: {
              PROMPT: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: 'You are a grumpy tavern keeper in a fantasy RPG. Keep replies under 2 sentences.'
              }
            }
          },
          {
            opcode: 'setCreativity',
            blockType: Scratch.BlockType.COMMAND,
            text: 'set AI temperature [TEMP] and top-K [TOPK]',
            arguments: {
              TEMP: {
                type: Scratch.ArgumentType.NUMBER,
                defaultValue: 0.8
              },
              TOPK: {
                type: Scratch.ArgumentType.NUMBER,
                defaultValue: 40
              }
            }
          },
          {
            opcode: 'initSession',
            blockType: Scratch.BlockType.COMMAND,
            text: 'initialize / reset AI session'
          },
          {
            opcode: 'destroySession',
            blockType: Scratch.BlockType.COMMAND,
            text: 'destroy AI session (free memory)'
          },
          '---',
          {
            opcode: 'askAI',
            blockType: Scratch.BlockType.REPORTER,
            text: 'ask AI [PROMPT]',
            arguments: {
              PROMPT: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: 'Hello! What drinks do you have?'
              }
            }
          },
          {
            opcode: 'askAIStateless',
            blockType: Scratch.BlockType.REPORTER,
            text: 'ask AI (one-off, no memory) [PROMPT]',
            arguments: {
              PROMPT: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: 'Generate a random fantasy sword name.'
              }
            }
          },
          {
            opcode: 'askAIJson',
            blockType: Scratch.BlockType.REPORTER,
            text: 'ask AI [PROMPT] with JSON schema [SCHEMA]',
            arguments: {
              PROMPT: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: 'The player offers 5 gold for a health potion.'
              },
              SCHEMA: {
                type: Scratch.ArgumentType.STRING,
                defaultValue: '{"type":"object","properties":{"reply":{"type":"string"},"accepted":{"type":"boolean"}},"required":["reply","accepted"]}'
              }
            }
          },
          '---',
          {
            opcode: 'isBusyGenerating',
            blockType: Scratch.BlockType.BOOLEAN,
            text: 'is AI currently generating?'
          },
          {
            opcode: 'getLastResponse',
            blockType: Scratch.BlockType.REPORTER,
            text: 'last AI response'
          },
          {
            opcode: 'getLastError',
            blockType: Scratch.BlockType.REPORTER,
            text: 'last AI error'
          }
        ]
      };
    }

    _getLanguageModel() {
      if (typeof LanguageModel !== 'undefined') {
        return LanguageModel;
      }
      if (typeof window !== 'undefined' && 'LanguageModel' in window) {
        return window.LanguageModel;
      }
      return null;
    }

    isApiSupported() {
      return this._getLanguageModel() !== null;
    }

    async getAvailability() {
      const LM = this._getLanguageModel();
      if (!LM) {
        return 'unsupported';
      }
      try {
        const status = await LM.availability(MODEL_OPTIONS);
        return String(status);
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
        return 'error';
      }
    }

    getDownloadProgress() {
      return this.downloadProgress;
    }

    setSystemPrompt(args) {
      this.systemPrompt = Scratch.Cast.toString(args.PROMPT);
    }

    setCreativity(args) {
      const temp = Scratch.Cast.toNumber(args.TEMP);
      const topK = Math.max(1, Math.round(Scratch.Cast.toNumber(args.TOPK)));
      this.temperature = Math.max(0, Math.min(2, temp));
      this.topK = topK;
    }

    destroySession() {
      if (this.session) {
        try {
          this.session.destroy();
        } catch (e) {
          // Ignore cleanup errors
        }
        this.session = null;
      }
    }

    async _createNewSession() {
      const LM = this._getLanguageModel();
      if (!LM) {
        throw new Error('LanguageModel API is not supported in this browser.');
      }

      const availability = await LM.availability(MODEL_OPTIONS);
      if (availability === 'unavailable') {
        throw new Error('Gemini Nano is unavailable on this device or browser.');
      }

      const self = this;
      const options = {
        ...MODEL_OPTIONS,
        temperature: this.temperature,
        topK: this.topK,
        initialPrompts: this.systemPrompt
          ? [{ role: 'system', content: this.systemPrompt }]
          : [],
        monitor(m) {
          m.addEventListener('downloadprogress', (e) => {
            if (e && typeof e.loaded === 'number') {
              self.downloadProgress = Math.round(e.loaded * 100);
            }
          });
        }
      };

      const session = await LM.create(options);
      this.downloadProgress = 100;
      return session;
    }

    async initSession() {
      this.lastError = '';
      this.destroySession();
      try {
        this.isBusy = true;
        this.session = await this._createNewSession();
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
      } finally {
        this.isBusy = false;
      }
    }

    async askAI(args) {
      const promptText = Scratch.Cast.toString(args.PROMPT);
      if (!promptText) return '';

      this.lastError = '';
      this.isBusy = true;

      try {
        if (!this.session) {
          this.session = await this._createNewSession();
        }
        const reply = await this.session.prompt(promptText);
        this.lastResponse = String(reply);
        return this.lastResponse;
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
        return '';
      } finally {
        this.isBusy = false;
      }
    }

    async askAIStateless(args) {
      const promptText = Scratch.Cast.toString(args.PROMPT);
      if (!promptText) return '';

      this.lastError = '';
      this.isBusy = true;
      let tempSession = null;

      try {
        tempSession = await this._createNewSession();
        const reply = await tempSession.prompt(promptText);
        this.lastResponse = String(reply);
        return this.lastResponse;
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
        return '';
      } finally {
        if (tempSession) {
          try {
            tempSession.destroy();
          } catch (e) {
            // Ignore cleanup errors
          }
        }
        this.isBusy = false;
      }
    }

    async askAIJson(args) {
      const promptText = Scratch.Cast.toString(args.PROMPT);
      const schemaRaw = Scratch.Cast.toString(args.SCHEMA);
      if (!promptText) return '{}';

      this.lastError = '';
      this.isBusy = true;

      try {
        const schemaObj = JSON.parse(schemaRaw);
        if (!this.session) {
          this.session = await this._createNewSession();
        }
        const reply = await this.session.prompt(promptText, {
          responseConstraint: schemaObj
        });
        this.lastResponse = String(reply);
        return this.lastResponse;
      } catch (err) {
        this.lastError = err && err.message ? err.message : String(err);
        return '{}';
      } finally {
        this.isBusy = false;
      }
    }

    isBusyGenerating() {
      return this.isBusy;
    }

    getLastResponse() {
      return this.lastResponse;
    }

    getLastError() {
      return this.lastError;
    }
  }

  Scratch.extensions.register(new LocalGeminiNanoExtension());
})(Scratch);
