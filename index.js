(function () {
  const PLUGIN_ID = "dev.bbylifesrt.sb-suite";
  const MAX_SEEN_IDS = 600;
  const MAX_PURGE_LIMIT = 1000;
  const PURGE_DELAY_MS = 400;
  const MAX_SPAM_LIMIT = 100;
  const SPAM_DELAY_MS = 180;

  const seenMessageIds = new Set();
  const reactedSelfIds = new Set();
  const reactedOtherIds = new Set();
  const mimicTargetIds = new Set();

  let selfEmojis = [];
  let reactAllEmoji = null;
  let activeTextStyle = null;
  let activePurgeJob = null;
  let activeSpamJob = null;
  let unsubscribeFlux = null;
  let unpatchSendMessage = null;

  const getUnbound = () => {
    try {
      return (
        (typeof window !== "undefined" && window.unbound) ||
        (typeof globalThis !== "undefined" && globalThis.unbound) ||
        null
      );
    } catch (e) {
      return null;
    }
  };

  const getMetro = () => {
    try {
      const ub = getUnbound();
      return (ub && ub.api && ub.api.metro) || (ub && ub.metro) || null;
    } catch (e) {
      return null;
    }
  };

  const safeFindByProps = (...props) => {
    try {
      const metro = getMetro();
      if (metro && typeof metro.findByProps === "function") {
        return metro.findByProps(...props);
      }
    } catch (e) {}
    return null;
  };

  const getDispatcher = () => {
    try {
      const ub = getUnbound();
      const api = ub && ub.api;
      if (api && api.flux && typeof api.flux.subscribe === "function") return api.flux;
      return safeFindByProps("dispatch", "subscribe");
    } catch (e) {
      return null;
    }
  };

  const getMessageActions = () => {
    try {
      const ub = getUnbound();
      if (ub && ub.api && ub.api.Messages) return ub.api.Messages;
      return (
        safeFindByProps("sendMessage", "deleteMessage") ||
        safeFindByProps("sendMessage", "receiveMessage") ||
        safeFindByProps("deleteMessage") ||
        safeFindByProps("sendMessage")
      );
    } catch (e) {
      return null;
    }
  };

  const getMessageStore = () => {
    return safeFindByProps("getMessages", "getMessage") || safeFindByProps("getMessages");
  };

  const getReactionActions = () => {
    return safeFindByProps("addReaction", "removeReaction") || safeFindByProps("addReaction");
  };

  const getCurrentUserId = () => {
    try {
      const userStore = safeFindByProps("getCurrentUser");
      if (userStore && typeof userStore.getCurrentUser === "function") {
        const me = userStore.getCurrentUser();
        if (me && me.id) return String(me.id);
      }
    } catch (e) {}
    return null;
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const addBoundedId = (set, id) => {
    if (!id) return false;
    try {
      const key = String(id);
      if (set.has(key)) return true;
      set.add(key);
      if (set.size > MAX_SEEN_IDS) {
        const oldest = set.values().next().value;
        set.delete(oldest);
      }
    } catch (e) {}
    return false;
  };

  const sendBotNotice = (channelId, text) => {
    if (!channelId || !text) return;
    try {
      const messagesModule = getMessageActions();
      if (messagesModule && typeof messagesModule.sendBotMessage === "function") {
        messagesModule.sendBotMessage(String(channelId), String(text));
      }
    } catch (e) {}
  };

  const deleteMessageSafe = (channelId, messageId) => {
    if (!channelId || !messageId) return false;
    try {
      const messagesModule = getMessageActions();
      if (messagesModule && typeof messagesModule.deleteMessage === "function") {
        const res = messagesModule.deleteMessage(String(channelId), String(messageId));
        if (res && typeof res.catch === "function") {
          res.catch(() => {});
        }
        return true;
      }
    } catch (e) {}
    return false;
  };

  const sendRawMessage = async (channelId, content) => {
    if (!channelId || typeof content !== "string" || content.length === 0) return;
    try {
      const messagesModule = getMessageActions();
      if (!messagesModule || typeof messagesModule.sendMessage !== "function") return;

      const payload = {
        content: content,
        tts: false,
        invalidEmojis: [],
        validNonShortcutEmojis: [],
        __sbBypassStyle: true
      };

      const res = messagesModule.sendMessage(String(channelId), payload);
      if (res && typeof res.catch === "function") {
        await res.catch(() => {});
      }
    } catch (e) {}
  };

  const SMALL_MAP = {
    a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", e: "ᵉ", f: "ᶠ", g: "ᵍ", h: "ʰ", i: "ⁱ",
    j: "ʲ", k: "ᵏ", l: "ˡ", m: "ᵐ", n: "ⁿ", o: "ᵒ", p: "ᵖ", q: "ᵠ", r: "ʳ",
    s: "ˢ", t: "ᵗ", u: "ᵘ", v: "ᵛ", w: "ʷ", x: "ˣ", y: "ʸ", z: "ᶻ",
    A: "ᴬ", B: "ᴮ", C: "ᶜ", D: "ᴰ", E: "ᴱ", F: "ᶠ", G: "ᴳ", H: "ᴴ", I: "ᴵ",
    J: "ᴶ", K: "ᴷ", L: "ᴸ", M: "ᴹ", N: "ᴺ", O: "ᴼ", P: "ᴾ", Q: "ᵠ", R: "ᴿ",
    S: "ˢ", T: "ᵀ", U: "ᵁ", V: "ⱽ", W: "ᵂ", X: "ˣ", Y: "ʸ", Z: "ᶻ"
  };

  const VALID_STYLES = [
    "bold",
    "italic",
    "bolditalic",
    "strike",
    "spoiler",
    "code",
    "mock",
    "small",
    "vapor",
    "uwu"
  ];

  const transformTextStyle = (text, style) => {
    try {
      if (!style || typeof text !== "string") return text;
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith(".")) return text;

      switch (style) {
        case "bold":
          return `**${text}**`;
        case "italic":
          return `*${text}*`;
        case "bolditalic":
          return `***${text}***`;
        case "strike":
          return `~~${text}~~`;
        case "spoiler":
          return `||${text}||`;
        case "code":
          return `\`${text}\``;
        case "mock": {
          let toggle = false;
          return text
            .split("")
            .map((ch) => {
              if (/[a-zA-Z]/.test(ch)) {
                toggle = !toggle;
                return toggle ? ch.toLowerCase() : ch.toUpperCase();
              }
              return ch;
            })
            .join("");
        }
        case "small":
          return text
            .split("")
            .map((ch) => SMALL_MAP[ch] || ch)
            .join("");
        case "vapor":
          return text
            .split("")
            .map((ch) => {
              const code = ch.charCodeAt(0);
              if (code >= 33 && code <= 126) return String.fromCharCode(code + 65248);
              if (ch === " ") return " ";
              return ch;
            })
            .join("");
        case "uwu":
          return text
            .replace(/[rl]/g, "w")
            .replace(/[RL]/g, "W")
            .replace(/n([aeiou])/gi, "ny$1")
            .replace(/ove/gi, "uv");
        default:
          return text;
      }
    } catch (e) {
      return text;
    }
  };

  const installSendInterceptor = () => {
    if (unpatchSendMessage) return;
    try {
      const messagesModule = getMessageActions();
      if (!messagesModule || typeof messagesModule.sendMessage !== "function") return;

      const originalSend = messagesModule.sendMessage;
      messagesModule.sendMessage = function (channelId, messageObj, ...rest) {
        try {
          if (messageObj && typeof messageObj === "object") {
            if (messageObj.__sbBypassStyle) {
              delete messageObj.__sbBypassStyle;
            } else if (activeTextStyle && typeof messageObj.content === "string") {
              messageObj.content = transformTextStyle(messageObj.content, activeTextStyle);
            }
          }
        } catch (e) {}
        return originalSend.apply(this, [channelId, messageObj, ...rest]);
      };

      unpatchSendMessage = () => {
        try {
          messagesModule.sendMessage = originalSend;
        } catch (e) {}
        unpatchSendMessage = null;
      };
    } catch (e) {}
  };

  const parseEmojiList = (rawInput) => {
    if (!rawInput || typeof rawInput !== "string") return [];
    try {
      const cleaned = rawInput.trim();
      if (!cleaned) return [];

      const results = [];
      const seenKeys = new Set();
      const tokenRegex = /<a?:[a-zA-Z0-9_]+:\d+>|[^\s]+/g;
      let match;

      while ((match = tokenRegex.exec(cleaned)) !== null) {
        const token = match[0];
        const customMatch = token.match(/^<a?:([a-zA-Z0-9_]+):(\d+)>$/);
        const item = customMatch
          ? {
              key: `custom:${customMatch[2]}`,
              name: customMatch[1],
              id: customMatch[2],
              animated: token.startsWith("<a:"),
              label: token
            }
          : {
              key: `unicode:${token}`,
              name: token,
              id: null,
              animated: false,
              label: token
            };

        if (!seenKeys.has(item.key)) {
          seenKeys.add(item.key);
          results.push(item);
        }
      }

      return results;
    } catch (e) {
      return [];
    }
  };

  const addSingleReaction = async (reactionModule, channelId, messageId, emojiObj) => {
    try {
      const emojiArg = emojiObj.id
        ? { id: emojiObj.id, name: emojiObj.name, animated: Boolean(emojiObj.animated) }
        : { name: emojiObj.name };

      const res = reactionModule.addReaction(String(channelId), String(messageId), emojiArg);
      if (res && typeof res.catch === "function") {
        await res.catch(() => {});
      }
    } catch (e) {}
  };

  const reactOrderedToMessage = async (channelId, messageId, emojiList, dedupSet) => {
    if (!channelId || !messageId || !Array.isArray(emojiList) || emojiList.length === 0) return;
    if (addBoundedId(dedupSet, messageId)) return;

    try {
      const reactionModule = getReactionActions();
      if (!reactionModule || typeof reactionModule.addReaction !== "function") return;

      for (const emojiObj of emojiList) {
        await addSingleReaction(reactionModule, channelId, messageId, emojiObj);
        await sleep(120);
      }
    } catch (e) {}
  };

  const extractAllTargetIds = (msg, content) => {
    const found = new Set();
    try {
      if (msg && Array.isArray(msg.mentions)) {
        for (const m of msg.mentions) {
          if (m && m.id) found.add(String(m.id));
        }
      }

      const mentionRegex = /<@!?(\d+)>/g;
      let match;
      while ((match = mentionRegex.exec(content)) !== null) {
        if (match[1]) found.add(String(match[1]));
      }

      const withoutCommand = content.replace(/^\.(?:un)?mimic\b/i, "").replace(/<@!?\d+>/g, " ");
      const idRegex = /\b(\d{15,22})\b/g;
      while ((match = idRegex.exec(withoutCommand)) !== null) {
        if (match[1]) found.add(String(match[1]));
      }
    } catch (e) {}
    return Array.from(found);
  };

  const collectOwnMessageIds = (channelId, myId, excludeMessageId) => {
    const ownIds = [];
    try {
      const store = getMessageStore();
      if (!store || typeof store.getMessages !== "function") return ownIds;

      const rawList = store.getMessages(channelId);
      if (!rawList) return ownIds;

      let items = [];
      if (Array.isArray(rawList)) {
        items = rawList;
      } else if (typeof rawList.toArray === "function") {
        items = rawList.toArray();
      } else if (rawList._array && Array.isArray(rawList._array)) {
        items = rawList._array;
      } else if (typeof rawList[Symbol.iterator] === "function") {
        items = Array.from(rawList);
      }

      for (let i = items.length - 1; i >= 0; i--) {
        const entry = items[i];
        const msg = entry && entry.message ? entry.message : entry;
        if (!msg || !msg.id) continue;
        const msgId = String(msg.id);
        if (excludeMessageId && msgId === String(excludeMessageId)) continue;

        const authorId = msg.author && msg.author.id ? String(msg.author.id) : null;
        if (authorId && authorId === myId && !ownIds.includes(msgId)) {
          ownIds.push(msgId);
        }
      }
    } catch (e) {}
    return ownIds;
  };

  const runPurge = async (channelId, myId, requestedCount, commandMessageId) => {
    try {
      if (activePurgeJob) {
        activePurgeJob.cancelled = true;
        activePurgeJob = null;
      }

      const limit = Math.max(1, Math.min(MAX_PURGE_LIMIT, requestedCount));
      const candidates = collectOwnMessageIds(channelId, myId, commandMessageId).slice(0, limit);

      deleteMessageSafe(channelId, commandMessageId);

      if (candidates.length === 0) {
        sendBotNotice(channelId, "No loaded messages from your account found to purge in this channel.");
        return;
      }

      const job = { cancelled: false };
      activePurgeJob = job;
      sendBotNotice(channelId, `Purging up to ${candidates.length} of your message(s)...`);

      let deletedCount = 0;
      for (const msgId of candidates) {
        if (job.cancelled) break;
        const ok = deleteMessageSafe(channelId, msgId);
        if (ok) deletedCount++;
        if (!job.cancelled) await sleep(PURGE_DELAY_MS);
      }

      if (activePurgeJob === job) activePurgeJob = null;

      if (job.cancelled) {
        sendBotNotice(channelId, `Purge cancelled. Attempted ${deletedCount} deletion(s).`);
      } else {
        sendBotNotice(channelId, `Purge complete. Attempted ${deletedCount} deletion(s).`);
      }
    } catch (e) {}
  };

  const runSpam = async (channelId, count, spamText, commandMessageId) => {
    try {
      if (activeSpamJob) {
        activeSpamJob.cancelled = true;
        activeSpamJob = null;
      }

      deleteMessageSafe(channelId, commandMessageId);

      const total = Math.max(1, Math.min(MAX_SPAM_LIMIT, count));
      const job = { cancelled: false };
      activeSpamJob = job;

      for (let i = 0; i < total; i++) {
        if (job.cancelled) break;
        await sendRawMessage(channelId, spamText);
        if (!job.cancelled && i < total - 1) {
          await sleep(SPAM_DELAY_MS);
        }
      }

      if (activeSpamJob === job) activeSpamJob = null;
    } catch (e) {}
  };

  const sendSbHelp = (channelId) => {
    const lines = [
      "**SB Utility Suite — Commands:**",
      "",
      "**Mimic:**",
      "• `.mimic @user1 @user2` — Mimic one or more users (or numeric IDs)",
      "• `.unmimic @user1` (or `.mimic remove @user1`) — Stop mimicking specific user(s)",
      "• `.mimic list` — Show active mimicked user IDs",
      "• `.mimic` (or `.mimic clear`) — Stop mimicking everyone",
      "",
      "**Auto-React:**",
      "• `.setemoji <emoji1> <emoji2> ...` — Auto-react to your own messages in order",
      "• `.emojistop` — Stop auto-reacting to your own messages",
      "• `.reactall <emoji>` — Auto-react to everyone else's messages",
      "• `.reactallstop` — Stop auto-reacting to everyone else",
      "",
      "**Text Style:**",
      "• `.style <bold|italic|bolditalic|strike|spoiler|code|mock|small|vapor|uwu>` — Style your outgoing messages",
      "• `.stylestop` — Reset outgoing text back to normal",
      "",
      "**Purge & Spam:**",
      `• \`.purge <1-${MAX_PURGE_LIMIT}>\` — Delete up to ${MAX_PURGE_LIMIT} of your messages in this channel`,
      "• `.purgestop` — Cancel an active purge",
      `• \`.spam <1-${MAX_SPAM_LIMIT}> <message>\` — Send a message repeatedly`,
      "• `.spamstop` — Cancel an active spam loop",
      "",
      "**Help:**",
      "• `.sbhelp` — Show this command list"
    ];
    sendBotNotice(channelId, lines.join("\n"));
  };

  const onMessageCreate = (event) => {
    try {
      if (!event || event.optimistic) return;
      const msg = event.message || event;
      if (!msg) return;

      const authorObj = msg.author || {};
      const authorId = authorObj.id ? String(authorObj.id) : null;
      const channelId = String(event.channelId || msg.channel_id || msg.channelId || "");
      const messageId = msg.id ? String(msg.id) : null;
      const content = typeof msg.content === "string" ? msg.content : "";
      const trimmed = content.trim();
      const lower = trimmed.toLowerCase();
      const myId = getCurrentUserId();

      if (!channelId) return;

      if (myId && authorId === myId && trimmed.startsWith(".")) {
        const spaceIdx = trimmed.indexOf(" ");
        const cmd = (spaceIdx === -1 ? lower : lower.slice(0, spaceIdx)).trim();
        const argText = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();
        const argLower = argText.toLowerCase();

        if (cmd === ".sbhelp") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          sendSbHelp(channelId);
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".unmimic") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          const ids = extractAllTargetIds(msg, trimmed);
          if (ids.length > 0) {
            for (const id of ids) mimicTargetIds.delete(id);
            sendBotNotice(
              channelId,
              `Removed ${ids.join(", ")}. Active mimic targets (${mimicTargetIds.size}): ${mimicTargetIds.size ? Array.from(mimicTargetIds).join(", ") : "none"}.`
            );
          } else {
            mimicTargetIds.clear();
            sendBotNotice(channelId, "Mimic stopped for all users.");
          }
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".mimic") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          if (!argText || argLower === "clear" || argLower === "stop") {
            mimicTargetIds.clear();
            sendBotNotice(channelId, "Mimic stopped for all users.");
            deleteMessageSafe(channelId, messageId);
            return;
          }
          if (argLower === "list") {
            sendBotNotice(
              channelId,
              mimicTargetIds.size
                ? `Currently mimicking (${mimicTargetIds.size}): ${Array.from(mimicTargetIds).join(", ")}`
                : "Not currently mimicking anyone."
            );
            deleteMessageSafe(channelId, messageId);
            return;
          }
          const ids = extractAllTargetIds(msg, trimmed);
          if (ids.length > 0) {
            const isRemoving = /^(remove|stop|del|delete)\b/i.test(argText);
            if (isRemoving) {
              for (const id of ids) mimicTargetIds.delete(id);
              sendBotNotice(
                channelId,
                `Removed ${ids.join(", ")}. Active mimic targets (${mimicTargetIds.size}): ${mimicTargetIds.size ? Array.from(mimicTargetIds).join(", ") : "none"}.`
              );
            } else {
              for (const id of ids) {
                if (id !== myId) mimicTargetIds.add(id);
              }
              sendBotNotice(
                channelId,
                `Mimicking (${mimicTargetIds.size}): ${Array.from(mimicTargetIds).join(", ")}`
              );
            }
          } else {
            mimicTargetIds.clear();
            sendBotNotice(channelId, "Mimic stopped for all users.");
          }
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".emojistop") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          selfEmojis = [];
          sendBotNotice(channelId, "Self auto-react stopped.");
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".setemoji") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          const parsedList = parseEmojiList(argText);
          if (parsedList.length === 0) {
            sendBotNotice(channelId, "Usage: `.setemoji <emoji1> <emoji2> ...` — Stop with `.emojistop`.");
          } else {
            selfEmojis = parsedList;
            const labels = parsedList.map((e) => e.label).join(" ");
            sendBotNotice(channelId, `Self auto-react order set (${parsedList.length}): ${labels}`);
          }
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".reactallstop") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          reactAllEmoji = null;
          sendBotNotice(channelId, "Everyone auto-react stopped.");
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".reactall") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          const parsedList = parseEmojiList(argText);
          if (parsedList.length === 0) {
            sendBotNotice(channelId, "Usage: `.reactall <emoji>` — Stop with `.reactallstop`.");
          } else {
            reactAllEmoji = parsedList[0];
            sendBotNotice(channelId, `Auto-reacting to everyone else with ${reactAllEmoji.label}.`);
          }
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".stylestop") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          activeTextStyle = null;
          sendBotNotice(channelId, "Text style reset to normal.");
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".style") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          if (!argLower || !VALID_STYLES.includes(argLower)) {
            sendBotNotice(
              channelId,
              `Available styles: \`${VALID_STYLES.join("`, `")}\`\nStop with \`.stylestop\`.`
            );
          } else {
            activeTextStyle = argLower;
            installSendInterceptor();
            sendBotNotice(channelId, `Text style set to **${activeTextStyle}**. Stop with \`.stylestop\`.`);
          }
          deleteMessageSafe(channelId, messageId);
          return;
        }

        if (cmd === ".purgestop") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          deleteMessageSafe(channelId, messageId);
          if (activePurgeJob) {
            activePurgeJob.cancelled = true;
            activePurgeJob = null;
            sendBotNotice(channelId, "Purge cancelled.");
          } else {
            sendBotNotice(channelId, "No active purge to cancel.");
          }
          return;
        }

        if (cmd === ".purge") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          const count = parseInt(argText, 10);
          if (!argText || Number.isNaN(count) || count < 1) {
            deleteMessageSafe(channelId, messageId);
            sendBotNotice(channelId, `Usage: \`.purge <1-${MAX_PURGE_LIMIT}>\` — Stop with \`.purgestop\`.`);
            return;
          }
          runPurge(channelId, myId, count, messageId);
          return;
        }

        if (cmd === ".spamstop") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          deleteMessageSafe(channelId, messageId);
          if (activeSpamJob) {
            activeSpamJob.cancelled = true;
            activeSpamJob = null;
            sendBotNotice(channelId, "Spam stopped.");
          } else {
            sendBotNotice(channelId, "No active spam loop to stop.");
          }
          return;
        }

        if (cmd === ".spam") {
          if (messageId && addBoundedId(seenMessageIds, messageId)) return;
          const spamMatch = argText.match(/^(\d+)\s+([\s\S]+)$/);
          if (!spamMatch) {
            deleteMessageSafe(channelId, messageId);
            sendBotNotice(channelId, `Usage: \`.spam <1-${MAX_SPAM_LIMIT}> <message>\` — Stop with \`.spamstop\`.`);
            return;
          }
          const count = parseInt(spamMatch[1], 10);
          const spamText = spamMatch[2];
          if (Number.isNaN(count) || count < 1 || !spamText) {
            deleteMessageSafe(channelId, messageId);
            sendBotNotice(channelId, `Usage: \`.spam <1-${MAX_SPAM_LIMIT}> <message>\` — Stop with \`.spamstop\`.`);
            return;
          }
          runSpam(channelId, count, spamText, messageId);
          return;
        }
      }

      if (myId && authorId === myId) {
        if (selfEmojis.length > 0 && messageId) {
          if (!addBoundedId(seenMessageIds, messageId)) {
            reactOrderedToMessage(channelId, messageId, selfEmojis, reactedSelfIds);
          }
        }
        return;
      }

      if (authorId && authorId !== myId) {
        if (messageId && addBoundedId(seenMessageIds, messageId)) return;

        if (mimicTargetIds.has(authorId) && content.length > 0) {
          sendRawMessage(channelId, content);
        }

        if (reactAllEmoji && messageId) {
          reactOrderedToMessage(channelId, messageId, [reactAllEmoji], reactedOtherIds);
        }
      }
    } catch (e) {}
  };

  const detachListener = () => {
    try {
      if (typeof unsubscribeFlux === "function") {
        unsubscribeFlux();
      }
    } catch (e) {}
    unsubscribeFlux = null;
  };

  const attachListener = () => {
    detachListener();
    try {
      const dispatcher = getDispatcher();
      if (!dispatcher || typeof dispatcher.subscribe !== "function") return;
      dispatcher.subscribe("MESSAGE_CREATE", onMessageCreate);
      unsubscribeFlux = () => {
        try {
          if (typeof dispatcher.unsubscribe === "function") {
            dispatcher.unsubscribe("MESSAGE_CREATE", onMessageCreate);
          }
        } catch (e) {}
      };
    } catch (e) {}
  };

  const start = () => {
    installSendInterceptor();
    attachListener();
  };

  const stop = () => {
    try {
      mimicTargetIds.clear();
      seenMessageIds.clear();
      reactedSelfIds.clear();
      reactedOtherIds.clear();
      selfEmojis = [];
      reactAllEmoji = null;
      activeTextStyle = null;
      if (activePurgeJob) {
        activePurgeJob.cancelled = true;
        activePurgeJob = null;
      }
      if (activeSpamJob) {
        activeSpamJob.cancelled = true;
        activeSpamJob = null;
      }
      if (typeof unpatchSendMessage === "function") {
        unpatchSendMessage();
      }
      detachListener();
    } catch (e) {}
  };

  const pluginExports = {
    start,
    stop,
    onLoad: start,
    onUnload: stop
  };

  if (typeof globalThis !== "undefined") {
    globalThis.start = start;
    globalThis.stop = stop;
    globalThis.onLoad = start;
    globalThis.onUnload = stop;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = pluginExports;
  }

  start();
})();
