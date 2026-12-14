(function () {
  const MAX_SEEN_IDS = 1000;
  const MAX_PURGE_LIMIT = 1000;
  const PURGE_DELAY_MS = 450;
  const MAX_SPAM_LIMIT = 100;
  const SPAM_DELAY_MS = 260;
  const MAX_BOMB_SECONDS = 30;
  const MAX_SLOWMODE_SECONDS = 21600;

  const seenMessageIds = new Set();
  const styledMessageIds = new Set();
  const reactedSelfIds = new Set();
  const reactedOtherIds = new Set();
  const spellReactedIds = new Set();

  const mimicTargetIds = new Set();
  const mockMimicIds = new Set();
  const reverseMimicIds = new Set();
  const afkNotifiedUsers = new Set();

  const snipedDeletes = new Map();
  const snipedEdits = new Map();
  const pendingBombs = new Map();

  let cachedUserId = null;
  let selfEmojis = [];
  let reactAllEmoji = null;
  let activeTextStyle = null;
  let autocorrectRule = null;
  let spellReactConfig = null;
  let parrotConfig = null;
  let afkConfig = null;
  let triggerConfig = null;
  let reactWordConfig = null;
  let autoDeleteCommands = true;

  let activePurgeJob = null;
  let activeSpamJob = null;
  let fakeTypeInterval = null;
  let detachFns = [];
  let sendPatchUnpatch = null;
  let started = false;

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
      return (ub && ub.metro) || (ub && ub.api && ub.api.metro) || null;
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

  const safeFindByStoreName = (name) => {
    try {
      const metro = getMetro();
      if (metro && typeof metro.findByStoreName === "function") {
        return metro.findByStoreName(name);
      }
    } catch (e) {}
    return null;
  };

  const getDispatcher = () => {
    try {
      const metro = getMetro();
      if (metro && metro.common && metro.common.FluxDispatcher) {
        return metro.common.FluxDispatcher;
      }
      const ub = getUnbound();
      if (ub && ub.api && ub.api.flux && typeof ub.api.flux.subscribe === "function") {
        return ub.api.flux;
      }
      return (
        safeFindByProps("dispatch", "subscribe", "register") ||
        safeFindByProps("_actionHandlers", "dispatch", "subscribe") ||
        safeFindByProps("_subscriptions", "dispatch", "subscribe") ||
        safeFindByProps("dispatch", "subscribe")
      );
    } catch (e) {
      return null;
    }
  };

  const getMessageActions = () => {
    return (
      safeFindByProps("sendMessage", "receiveMessage") ||
      safeFindByProps("sendMessage", "deleteMessage") ||
      safeFindByProps("sendMessage", "editMessage") ||
      safeFindByProps("deleteMessage", "editMessage") ||
      safeFindByProps("sendMessage")
    );
  };

  const getMessageStore = () => {
    return (
      safeFindByStoreName("MessageStore") ||
      safeFindByProps("getMessages", "getMessage") ||
      safeFindByProps("getMessages")
    );
  };

  const getUserStore = () => {
    return (
      safeFindByStoreName("UserStore") ||
      safeFindByProps("getCurrentUser", "getUser") ||
      safeFindByProps("getCurrentUser")
    );
  };

  const getGuildStore = () => {
    return (
      safeFindByStoreName("GuildStore") ||
      safeFindByProps("getGuild", "getGuilds") ||
      safeFindByProps("getGuild")
    );
  };

  const getGuildMemberStore = () => {
    return (
      safeFindByStoreName("GuildMemberStore") ||
      safeFindByProps("getMember", "getNick") ||
      safeFindByProps("getMember")
    );
  };

  const getPermissionStore = () => {
    return (
      safeFindByStoreName("PermissionStore") ||
      safeFindByProps("can", "getChannelPermissions") ||
      safeFindByProps("can")
    );
  };

  const getReactionActions = () => {
    return (
      safeFindByProps("addReaction", "removeReaction") ||
      safeFindByProps("addReaction")
    );
  };

  const getTypingActions = () => {
    return (
      safeFindByProps("startTyping", "stopTyping") ||
      safeFindByProps("startTyping")
    );
  };

  const getChannelStore = () => {
    return (
      safeFindByStoreName("ChannelStore") ||
      safeFindByProps("getChannel", "getDMFromUserId") ||
      safeFindByProps("getChannel")
    );
  };

  const getGuildChannelsStore = () => {
    return (
      safeFindByStoreName("GuildChannelStore") ||
      safeFindByProps("getChannels", "getDefaultChannel") ||
      safeFindByProps("getChannels")
    );
  };

  const getVoiceStateStore = () => {
    return (
      safeFindByStoreName("VoiceStateStore") ||
      safeFindByProps("getVoiceStatesForChannel") ||
      safeFindByProps("getVoiceStateForUser")
    );
  };

  const getGuildMemberActions = () => {
    return (
      safeFindByProps("setChannel", "setServerMute") ||
      safeFindByProps("setServerMute", "setServerDeaf") ||
      safeFindByProps("changeNickname") ||
      safeFindByProps("modifyGuildMember") ||
      safeFindByProps("setNick")
    );
  };

  const getChannelActions = () => {
    return (
      safeFindByProps("updateSlowmode", "overwritePermissions") ||
      safeFindByProps("editChannel", "overwritePermissions") ||
      safeFindByProps("setChannelRateLimitPerUser") ||
      safeFindByProps("updateChannel")
    );
  };

  const getPinActions = () => {
    return (
      safeFindByProps("pinMessage", "unpinMessage") ||
      safeFindByProps("pinMessage") ||
      safeFindByProps("unpinMessage")
    );
  };

  const getRoleActions = () => {
    return (
      safeFindByProps("updateRole", "deleteRole") ||
      safeFindByProps("patchRole") ||
      safeFindByProps("editRole")
    );
  };

  const getReadStateActions = () => {
    return (
      safeFindByProps("ack", "bulkAck") ||
      safeFindByProps("ackGuild", "ackChannel") ||
      safeFindByProps("markAsRead")
    );
  };

  const getCurrentUserId = () => {
    if (cachedUserId) return cachedUserId;
    try {
      const store = getUserStore();
      if (store && typeof store.getCurrentUser === "function") {
        const me = store.getCurrentUser();
        if (me && me.id) {
          cachedUserId = String(me.id);
          return cachedUserId;
        }
      }
    } catch (e) {}
    return null;
  };

  const hasChannelPermission = (permissionName, channelOrGuild) => {
    try {
      const permStore = getPermissionStore();
      if (!permStore || typeof permStore.can !== "function") return true;
      const permsObj = safeFindByProps("ADMINISTRATOR", "MANAGE_MESSAGES", "MOVE_MEMBERS");
      const bit = permsObj && permsObj[permissionName] ? permsObj[permissionName] : null;
      if (bit && channelOrGuild) {
        return Boolean(permStore.can(bit, channelOrGuild));
      }
      return Boolean(permStore.can(permissionName, channelOrGuild));
    } catch (e) {
      return true;
    }
  };

  const snowflakeToDate = (idStr) => {
    try {
      if (!idStr || !/^\d{15,22}$/.test(String(idStr)) || typeof BigInt !== "function") {
        return "Unknown";
      }
      const ms = Number((BigInt(String(idStr)) >> 22n) + 1420070400000n);
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? "Unknown" : d.toISOString().split("T")[0];
    } catch (e) {
      return "Unknown";
    }
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const makeNonce = () => {
    try {
      if (typeof BigInt === "function") {
        const big =
          (BigInt(Math.max(0, Date.now() - 1420070400000)) << 22n) +
          BigInt(Math.floor(Math.random() * 4194303));
        return big.toString();
      }
    } catch (e) {}
    return String(Date.now()) + String(Math.floor(Math.random() * 100000));
  };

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

  const setBoundedMap = (map, key, value) => {
    if (!key) return;
    try {
      const k = String(key);
      if (map.has(k)) map.delete(k);
      map.set(k, value);
      if (map.size > MAX_SEEN_IDS) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
      }
    } catch (e) {}
  };

  const sendBotNotice = (channelId, text) => {
    if (!channelId || !text) return;
    setTimeout(() => {
      try {
        const messagesModule = getMessageActions();
        if (messagesModule && typeof messagesModule.sendBotMessage === "function") {
          messagesModule.sendBotMessage(String(channelId), String(text));
          return;
        }
      } catch (e) {}

      try {
        const dispatcher = getDispatcher();
        if (dispatcher && typeof dispatcher.dispatch === "function") {
          dispatcher.dispatch({
            type: "MESSAGE_CREATE",
            channelId: String(channelId),
            optimistic: false,
            isPushNotification: false,
            message: {
              id: makeNonce(),
              type: 0,
              flags: 64,
              channel_id: String(channelId),
              content: String(text),
              timestamp: new Date().toISOString(),
              edited_timestamp: null,
              state: "SENT",
              tts: false,
              mention_everyone: false,
              mentions: [],
              mention_roles: [],
              attachments: [],
              embeds: [],
              author: {
                id: "1",
                username: "SB Suite",
                global_name: "SB Suite",
                discriminator: "0000",
                avatar: null,
                bot: true
              }
            }
          });
        }
      } catch (e) {}
    }, 100);
  };

  const deleteMessageSafe = (channelId, messageId, delayMs = 250) => {
    if (!channelId || !messageId) return;
    setTimeout(() => {
      try {
        const messagesModule = getMessageActions();
        if (messagesModule && typeof messagesModule.deleteMessage === "function") {
          const res = messagesModule.deleteMessage(String(channelId), String(messageId));
          if (res && typeof res.catch === "function") {
            res.catch(() => {});
          }
        }
      } catch (e) {}
    }, delayMs);
  };

  const deleteCommandIfEnabled = (channelId, messageId) => {
    if (autoDeleteCommands && channelId && messageId) {
      deleteMessageSafe(channelId, messageId, 280);
    }
  };

  const editMessageSafe = async (channelId, messageId, newContent) => {
    if (!channelId || !messageId) return false;
    try {
      const messagesModule = getMessageActions();
      if (messagesModule && typeof messagesModule.editMessage === "function") {
        const res = messagesModule.editMessage(String(channelId), String(messageId), {
          content: String(newContent)
        });
        if (res && typeof res.catch === "function") {
          await res.catch(() => {});
        }
        return true;
      }
    } catch (e) {}
    return false;
  };

  const sendRawMessage = async (channelId, content, extraOptions) => {
    if (!channelId || typeof content !== "string" || content.length === 0) return null;
    try {
      const messagesModule = getMessageActions();
      if (!messagesModule || typeof messagesModule.sendMessage !== "function") return null;

      const nonce = (extraOptions && extraOptions.nonce) || makeNonce();
      const payload = {
        content: content,
        tts: false,
        invalidEmojis: [],
        validNonShortcutEmojis: []
      };

      const options = { nonce };
      if (extraOptions && extraOptions.messageReference) {
        payload.messageReference = extraOptions.messageReference;
        payload.message_reference = extraOptions.messageReference;
        options.messageReference = extraOptions.messageReference;
      }

      const res = messagesModule.sendMessage(String(channelId), payload, undefined, options);
      if (res && typeof res.then === "function") {
        return await res.catch(() => null);
      }
      return res;
    } catch (e) {
      return null;
    }
  };

  const SMALL_MAP = {
    a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", e: "ᵉ", f: "ᶠ", g: "ᵍ", h: "ʰ", i: "ⁱ",
    j: "ʲ", k: "ᵏ", l: "ˡ", m: "ᵐ", n: "ⁿ", o: "ᵒ", p: "ᵖ", q: "ᵠ", r: "ʳ",
    s: "ˢ", t: "ᵗ", u: "ᵘ", v: "ᵛ", w: "ʷ", x: "ˣ", y: "ʸ", z: "ᶻ",
    A: "ᴬ", B: "ᴮ", C: "ᶜ", D: "ᴰ", E: "ᴱ", F: "ᶠ", G: "ᴳ", H: "ᴴ", I: "ᴵ",
    J: "ᴶ", K: "ᴷ", L: "ᴸ", M: "ᴹ", N: "ᴺ", O: "ᴼ", P: "ᴾ", Q: "ᵠ", R: "ᴿ",
    S: "ˢ", T: "ᵀ", U: "ᵁ", V: "ⱽ", W: "ᵂ", X: "ˣ", Y: "ʸ", Z: "ᶻ"
  };

  const LEET_MAP = {
    a: "4", e: "3", i: "1", o: "0", s: "5", t: "7", b: "8", g: "9",
    A: "4", E: "3", I: "1", O: "0", S: "5", T: "7", B: "8", G: "9"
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
    "uwu",
    "clap",
    "leet",
    "piglatin"
  ];

  const toMockingCaps = (text) => {
    let toggle = false;
    return String(text)
      .split("")
      .map((ch) => {
        if (/[a-zA-Z]/.test(ch)) {
          toggle = !toggle;
          return toggle ? ch.toLowerCase() : ch.toUpperCase();
        }
        return ch;
      })
      .join("");
  };

  const toReversedText = (text) => Array.from(String(text)).reverse().join("");

  const toClapText = (text) =>
    String(text)
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .join(" 👏 ");

  const toLeetText = (text) =>
    String(text)
      .split("")
      .map((ch) => LEET_MAP[ch] || ch)
      .join("");

  const toPigLatinWord = (word) => {
    if (!/^[a-zA-Z]+$/.test(word)) return word;
    const match = word.match(/^([^aeiouAEIOU]+)(.*)$/);
    if (!match) return `${word}way`;
    const prefix = match[1];
    const rest = match[2];
    const isCapitalized = word[0] === word[0].toUpperCase();
    const combined = `${rest}${prefix.toLowerCase()}ay`;
    if (!isCapitalized) return combined;
    return combined.charAt(0).toUpperCase() + combined.slice(1);
  };

  const toPigLatinText = (text) =>
    String(text).replace(/[a-zA-Z]+/g, (w) => toPigLatinWord(w));

  const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const applyAutocorrect = (text) => {
    if (!autocorrectRule || !autocorrectRule.word || typeof text !== "string") return text;
    try {
      const pattern = new RegExp(`\\b${escapeRegex(autocorrectRule.word)}\\b`, "gi");
      return text.replace(pattern, autocorrectRule.replacement);
    } catch (e) {
      return text;
    }
  };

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
        case "mock":
          return toMockingCaps(text);
        case "small":
          return text.split("").map((ch) => SMALL_MAP[ch] || ch).join("");
        case "vapor":
          return text
            .split("")
            .map((ch) => {
              const code = ch.charCodeAt(0);
              if (code >= 33 && code <= 126) return String.fromCharCode(code + 65248);
              if (ch === " ") return "　";
              return ch;
            })
            .join("");
        case "uwu":
          return text
            .replace(/[rl]/g, "w")
            .replace(/[RL]/g, "W")
            .replace(/n([aeiou])/gi, "ny$1")
            .replace(/ove/gi, "uv");
        case "clap":
          return toClapText(text);
        case "leet":
          return toLeetText(text);
        case "piglatin":
          return toPigLatinText(text);
        default:
          return text;
      }
    } catch (e) {
      return text;
    }
  };

  const computeTransformedContent = (rawContent) => {
    if (typeof rawContent !== "string") return rawContent;
    if (!activeTextStyle && !autocorrectRule) return rawContent;
    if (rawContent.trim().startsWith(".")) return rawContent;

    let updated = rawContent;
    if (autocorrectRule) updated = applyAutocorrect(updated);
    if (activeTextStyle) updated = transformTextStyle(updated, activeTextStyle);
    return updated;
  };

  const findMessagePayloadObject = (args) => {
    if (!Array.isArray(args)) return null;
    for (let i = 0; i < args.length; i++) {
      const item = args[i];
      if (!item || typeof item !== "object") continue;
      if (typeof item.content === "string") return item;
      if (item.message && typeof item.message.content === "string") return item.message;
      if (item.payload && typeof item.payload.content === "string") return item.payload;
    }
    return null;
  };

  const transformSendArgsInPlace = (args) => {
    try {
      if (!Array.isArray(args)) return;
      if (!activeTextStyle && !autocorrectRule) return;

      const msgPayload = findMessagePayloadObject(args);
      if (!msgPayload || typeof msgPayload.content !== "string") return;
      if (msgPayload.content.trim().startsWith(".")) return;

      const nextContent = computeTransformedContent(msgPayload.content);
      if (typeof nextContent === "string" && nextContent !== msgPayload.content) {
        msgPayload.content = nextContent;
        const nonce = (args[3] && args[3].nonce) || msgPayload.nonce || null;
        if (nonce) {
          addBoundedId(styledMessageIds, nonce);
        }
      }
    } catch (e) {}
  };

  const attachSendMessageInterceptor = () => {
    if (typeof sendPatchUnpatch === "function") {
      try {
        sendPatchUnpatch();
      } catch (e) {}
      sendPatchUnpatch = null;
    }

    try {
      const messagesModule = getMessageActions();
      if (!messagesModule || typeof messagesModule.sendMessage !== "function") return;

      const ub = getUnbound();
      const patcher =
        (ub && ub.patcher) ||
        (ub && ub.api && ub.api.patcher) ||
        safeFindByProps("before", "after", "instead");

      if (patcher && typeof patcher.before === "function") {
        const unpatch = patcher.before(messagesModule, "sendMessage", (data) => {
          if (!started) return;
          if (Array.isArray(data)) {
            transformSendArgsInPlace(data);
          } else if (data && Array.isArray(data.args)) {
            transformSendArgsInPlace(data.args);
          } else if (arguments.length > 0 && Array.isArray(arguments[0])) {
            transformSendArgsInPlace(arguments[0]);
          }
        });
        sendPatchUnpatch = () => {
          try {
            if (typeof unpatch === "function") unpatch();
          } catch (e) {}
        };
        return;
      }

      const originalSend = messagesModule.sendMessage;
      if (!originalSend.__sbSuiteWrapped) {
        const wrappedSend = function (...args) {
          if (started) {
            transformSendArgsInPlace(args);
          }
          return originalSend.apply(this, args);
        };
        wrappedSend.__sbSuiteWrapped = true;
        messagesModule.sendMessage = wrappedSend;
        sendPatchUnpatch = () => {
          try {
            if (messagesModule.sendMessage === wrappedSend) {
              messagesModule.sendMessage = originalSend;
            }
          } catch (e) {}
        };
      }
    } catch (e) {}
  };

  const LETTER_EMOJIS = {
    a: ["🇦", "🅰️"], b: ["🇧", "🅱️"], c: ["🇨", "©️"], d: ["🇩"], e: ["🇪", "3️⃣"],
    f: ["🇫"], g: ["🇬"], h: ["🇭"], i: ["🇮", "ℹ️", "1️⃣"], j: ["🇯"],
    k: ["🇰"], l: ["🇱", "1️⃣"], m: ["🇲", "Ⓜ️"], n: ["🇳"], o: ["🇴", "🅾️", "0️⃣", "⭕"],
    p: ["🇵", "🅿️"], q: ["🇶"], r: ["🇷", "®️"], s: ["🇸", "5️⃣", "💲"], t: ["🇹", "✝️"],
    u: ["🇺"], v: ["🇻"], w: ["🇼"], x: ["🇽", "❌", "✖️"], y: ["🇾"],
    z: ["🇿"],
    "0": ["0️⃣", "🅾️"], "1": ["1️⃣"], "2": ["2️⃣"], "3": ["3️⃣"], "4": ["4️⃣"],
    "5": ["5️⃣"], "6": ["6️⃣"], "7": ["7️⃣"], "8": ["8️⃣"], "9": ["9️⃣"],
    "!": ["❗", "❕"], "?": ["❓", "❔"]
  };

  const buildSpellEmojis = (word) => {
    const chars = String(word || "").toLowerCase().split("");
    const list = [];
    const used = new Set();
    for (const ch of chars) {
      const variants = LETTER_EMOJIS[ch];
      if (!variants) continue;
      for (const emoji of variants) {
        if (!used.has(emoji)) {
          used.add(emoji);
          list.push({
            key: `unicode:${emoji}`,
            name: emoji,
            id: null,
            animated: false,
            label: emoji
          });
          break;
        }
      }
    }
    return list;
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

    await sleep(220);

    try {
      const reactionModule = getReactionActions();
      if (!reactionModule || typeof reactionModule.addReaction !== "function") return;

      for (const emojiObj of emojiList) {
        await addSingleReaction(reactionModule, channelId, messageId, emojiObj);
        await sleep(180);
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

      const withoutCommand = content.replace(/^\.[a-z0-9_]+\b/i, "").replace(/<@!?\d+>/g, " ");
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
        if (authorId && myId && authorId === myId && !ownIds.includes(msgId)) {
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

      deleteCommandIfEnabled(channelId, commandMessageId);
      await sleep(300);

      if (candidates.length === 0) {
        sendBotNotice(channelId, "No loaded messages from your account found to purge in this channel.");
        return;
      }

      const job = { cancelled: false };
      activePurgeJob = job;
      sendBotNotice(channelId, `Purging ${candidates.length} of your message(s)...`);

      let deletedCount = 0;
      for (const msgId of candidates) {
        if (job.cancelled) break;
        deleteMessageSafe(channelId, msgId, 0);
        deletedCount++;
        if (!job.cancelled) await sleep(PURGE_DELAY_MS);
      }

      if (activePurgeJob === job) activePurgeJob = null;

      if (job.cancelled) {
        sendBotNotice(channelId, `Purge cancelled. Deleted ${deletedCount} message(s).`);
      } else {
        sendBotNotice(channelId, `Purge complete. Deleted ${deletedCount} message(s).`);
      }
    } catch (e) {}
  };

  const runSpam = async (channelId, count, spamText, commandMessageId) => {
    try {
      if (activeSpamJob) {
        activeSpamJob.cancelled = true;
        activeSpamJob = null;
      }

      deleteCommandIfEnabled(channelId, commandMessageId);
      await sleep(280);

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

  const executeBombTimer = async (channelId, sentId, seconds, text) => {
    try {
      for (let remaining = seconds - 1; remaining >= 1; remaining--) {
        await sleep(1000);
        await editMessageSafe(channelId, sentId, `${text} *(💣 ${remaining}s)*`);
      }
      await sleep(1000);
      await editMessageSafe(channelId, sentId, "💥");
      await sleep(450);
      deleteMessageSafe(channelId, sentId, 0);
    } catch (e) {}
  };

  const runBombCountdown = async (channelId, seconds, text, commandMessageId) => {
    try {
      deleteCommandIfEnabled(channelId, commandMessageId);
      await sleep(250);
      const totalSeconds = Math.max(1, Math.min(MAX_BOMB_SECONDS, seconds));
      const nonce = makeNonce();
      pendingBombs.set(nonce, { channelId: String(channelId), seconds: totalSeconds, text });

      const sent = await sendRawMessage(channelId, `${text} *(💣 ${totalSeconds}s)*`, { nonce });
      const sentId =
        (sent && sent.body && sent.body.id) ||
        (sent && sent.id) ||
        null;

      if (sentId && pendingBombs.has(nonce)) {
        pendingBombs.delete(nonce);
        executeBombTimer(channelId, String(sentId), totalSeconds, text);
      } else {
        setTimeout(() => pendingBombs.delete(nonce), 12000);
      }
    } catch (e) {}
  };

  const stopFakeTyping = () => {
    if (fakeTypeInterval) {
      clearInterval(fakeTypeInterval);
      fakeTypeInterval = null;
    }
  };

  const startFakeTyping = (channelId) => {
    stopFakeTyping();
    const typingActions = getTypingActions();
    if (!typingActions || typeof typingActions.startTyping !== "function") {
      sendBotNotice(channelId, "Typing module not available on this build.");
      return;
    }
    const trigger = () => {
      try {
        typingActions.startTyping(String(channelId));
      } catch (e) {}
    };
    setTimeout(trigger, 150);
    fakeTypeInterval = setInterval(trigger, 7500);
    sendBotNotice(channelId, "Ghost typing started. Stop with `.faketypestop` or `.stopall`.");
  };

  const runStopAll = (channelId) => {
    try {
      mimicTargetIds.clear();
      mockMimicIds.clear();
      reverseMimicIds.clear();
      afkNotifiedUsers.clear();
      selfEmojis = [];
      reactAllEmoji = null;
      activeTextStyle = null;
      autocorrectRule = null;
      spellReactConfig = null;
      parrotConfig = null;
      afkConfig = null;
      triggerConfig = null;
      reactWordConfig = null;
      pendingBombs.clear();
      stopFakeTyping();

      if (activePurgeJob) {
        activePurgeJob.cancelled = true;
        activePurgeJob = null;
      }
      if (activeSpamJob) {
        activeSpamJob.cancelled = true;
        activeSpamJob = null;
      }

      if (channelId) {
        sendBotNotice(channelId, "Stopped all active mimics, auto-reacts, styles, triggers, AFK, typing loops, purges, and spam jobs.");
      }
    } catch (e) {}
  };

  const runVcShuffle = async (channelId, myId) => {
    try {
      const channelStore = getChannelStore();
      const guildChannelsStore = getGuildChannelsStore();
      const voiceStateStore = getVoiceStateStore();
      const memberActions = getGuildMemberActions();

      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;

      if (!guildId || !voiceStateStore || !guildChannelsStore || !memberActions || typeof memberActions.setChannel !== "function") {
        sendBotNotice(channelId, "VC shuffle requires a server channel and Move Members permission.");
        return;
      }

      if (!hasChannelPermission("MOVE_MEMBERS", currentChannel)) {
        sendBotNotice(channelId, "Missing Move Members permission for `.vcshuffle`.");
        return;
      }

      const myVoiceState =
        typeof voiceStateStore.getVoiceStateForUser === "function"
          ? voiceStateStore.getVoiceStateForUser(myId)
          : null;
      const homeVcId = myVoiceState && myVoiceState.channelId ? String(myVoiceState.channelId) : null;

      if (!homeVcId) {
        sendBotNotice(channelId, "Join a voice channel first before running `.vcshuffle`.");
        return;
      }

      const guildChannels = guildChannelsStore.getChannels(guildId);
      const vocalList = (guildChannels && guildChannels.VOCAL) || [];
      const otherVcs = vocalList
        .map((entry) => (entry && entry.channel ? entry.channel : entry))
        .filter((ch) => ch && ch.id && String(ch.id) !== homeVcId);

      if (otherVcs.length === 0) {
        sendBotNotice(channelId, "No second voice channel found in this server to shuffle into.");
        return;
      }

      const states =
        typeof voiceStateStore.getVoiceStatesForChannel === "function"
          ? voiceStateStore.getVoiceStatesForChannel(homeVcId)
          : null;
      const userIds = states ? Object.keys(states) : [];

      if (userIds.length === 0) {
        sendBotNotice(channelId, "No users found in your voice channel.");
        return;
      }

      const targetVcId = String(otherVcs[Math.floor(Math.random() * otherVcs.length)].id);
      sendBotNotice(channelId, `Shuffling ${userIds.length} user(s)...`);

      for (const uid of userIds) {
        try {
          memberActions.setChannel(guildId, uid, targetVcId);
        } catch (e) {}
        await sleep(250);
      }

      await sleep(600);

      for (const uid of userIds) {
        try {
          memberActions.setChannel(guildId, uid, homeVcId);
        } catch (e) {}
        await sleep(250);
      }
    } catch (e) {
      sendBotNotice(channelId, "VC shuffle failed (check Move Members permission).");
    }
  };

  const runNicknameChange = async (channelId, targetUserId, newNick) => {
    try {
      const channelStore = getChannelStore();
      const memberActions = getGuildMemberActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;

      if (!guildId || !memberActions) {
        sendBotNotice(channelId, "Nickname change only works inside a server with Manage Nicknames permission.");
        return;
      }

      if (typeof memberActions.changeNickname === "function") {
        await memberActions.changeNickname(guildId, targetUserId, newNick);
        sendBotNotice(channelId, `Updated nickname for ${targetUserId} to **${newNick}**.`);
      } else if (typeof memberActions.modifyGuildMember === "function") {
        await memberActions.modifyGuildMember(guildId, targetUserId, { nick: newNick });
        sendBotNotice(channelId, `Updated nickname for ${targetUserId} to **${newNick}**.`);
      } else if (typeof memberActions.setNick === "function") {
        await memberActions.setNick(guildId, targetUserId, newNick);
        sendBotNotice(channelId, `Updated nickname for ${targetUserId} to **${newNick}**.`);
      } else {
        sendBotNotice(channelId, "Nickname action module not available on this build.");
      }
    } catch (e) {
      sendBotNotice(channelId, "Failed to change nickname (check Manage Nicknames permission).");
    }
  };

  const runVcKick = async (channelId, targetUserId) => {
    try {
      const channelStore = getChannelStore();
      const memberActions = getGuildMemberActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;

      if (!guildId || !memberActions || typeof memberActions.setChannel !== "function") {
        sendBotNotice(channelId, "VC kick requires a server channel and Move Members permission.");
        return;
      }
      if (!hasChannelPermission("MOVE_MEMBERS", currentChannel)) {
        sendBotNotice(channelId, "Missing Move Members permission for `.vckick`.");
        return;
      }
      const res = memberActions.setChannel(guildId, targetUserId, null);
      if (res && typeof res.catch === "function") await res.catch(() => {});
      sendBotNotice(channelId, `Disconnected ${targetUserId} from voice.`);
    } catch (e) {
      sendBotNotice(channelId, "Failed to VC kick (check Move Members permission).");
    }
  };

  const runVcMuteOrDeafen = async (channelId, targetUserId, mode) => {
    try {
      const channelStore = getChannelStore();
      const voiceStateStore = getVoiceStateStore();
      const memberActions = getGuildMemberActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;

      if (!guildId || !memberActions) {
        sendBotNotice(channelId, "Voice moderation requires a server channel.");
        return;
      }

      const vs =
        voiceStateStore && typeof voiceStateStore.getVoiceStateForUser === "function"
          ? voiceStateStore.getVoiceStateForUser(targetUserId)
          : null;

      if (mode === "mute") {
        if (!hasChannelPermission("MUTE_MEMBERS", currentChannel)) {
          sendBotNotice(channelId, "Missing Mute Members permission for `.vcmute`.");
          return;
        }
        const nextMuted = !(vs && (vs.mute || vs.serverMute));
        if (typeof memberActions.setServerMute === "function") {
          const r = memberActions.setServerMute(guildId, targetUserId, nextMuted);
          if (r && typeof r.catch === "function") await r.catch(() => {});
        } else if (typeof memberActions.modifyGuildMember === "function") {
          const r = memberActions.modifyGuildMember(guildId, targetUserId, { mute: nextMuted });
          if (r && typeof r.catch === "function") await r.catch(() => {});
        } else {
          sendBotNotice(channelId, "Server mute action not available on this build.");
          return;
        }
        sendBotNotice(channelId, `${nextMuted ? "Server-muted" : "Unmuted"} ${targetUserId}.`);
      } else {
        if (!hasChannelPermission("DEAFEN_MEMBERS", currentChannel)) {
          sendBotNotice(channelId, "Missing Deafen Members permission for `.vcdeafen`.");
          return;
        }
        const nextDeaf = !(vs && (vs.deaf || vs.serverDeaf));
        if (typeof memberActions.setServerDeaf === "function") {
          const r = memberActions.setServerDeaf(guildId, targetUserId, nextDeaf);
          if (r && typeof r.catch === "function") await r.catch(() => {});
        } else if (typeof memberActions.modifyGuildMember === "function") {
          const r = memberActions.modifyGuildMember(guildId, targetUserId, { deaf: nextDeaf });
          if (r && typeof r.catch === "function") await r.catch(() => {});
        } else {
          sendBotNotice(channelId, "Server deafen action not available on this build.");
          return;
        }
        sendBotNotice(channelId, `${nextDeaf ? "Server-deafened" : "Undeafened"} ${targetUserId}.`);
      }
    } catch (e) {
      sendBotNotice(channelId, "Voice moderation action failed (check permissions).");
    }
  };

  const runPinAction = async (channelId, targetMessageId, shouldPin) => {
    try {
      const channelStore = getChannelStore();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      if (currentChannel && currentChannel.guild_id && !hasChannelPermission("MANAGE_MESSAGES", currentChannel)) {
        sendBotNotice(channelId, "Missing Manage Messages permission for pin/unpin.");
        return;
      }

      let msgId = targetMessageId;
      if (!msgId) {
        const ownIds = collectOwnMessageIds(channelId, getCurrentUserId(), null);
        msgId = ownIds[0] || null;
      }
      if (!msgId) {
        sendBotNotice(channelId, "Provide a message ID or send a message first.");
        return;
      }

      const pinMod = getPinActions();
      if (shouldPin && pinMod && typeof pinMod.pinMessage === "function") {
        const r = pinMod.pinMessage({ id: String(channelId) }, String(msgId));
        if (r && typeof r.catch === "function") await r.catch(() => {});
        sendBotNotice(channelId, `Pinned message ${msgId}.`);
      } else if (!shouldPin && pinMod && typeof pinMod.unpinMessage === "function") {
        const r = pinMod.unpinMessage({ id: String(channelId) }, String(msgId));
        if (r && typeof r.catch === "function") await r.catch(() => {});
        sendBotNotice(channelId, `Unpinned message ${msgId}.`);
      } else {
        sendBotNotice(channelId, "Pin module not available on this build.");
      }
    } catch (e) {
      sendBotNotice(channelId, "Pin/unpin failed (check Manage Messages permission).");
    }
  };

  const runSlowmode = async (channelId, seconds) => {
    try {
      const channelStore = getChannelStore();
      const chActions = getChannelActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      if (!currentChannel || !currentChannel.guild_id) {
        sendBotNotice(channelId, "Slowmode only works inside a server channel.");
        return;
      }
      if (!hasChannelPermission("MANAGE_CHANNELS", currentChannel)) {
        sendBotNotice(channelId, "Missing Manage Channels permission for `.slowmode`.");
        return;
      }
      const clamped = Math.max(0, Math.min(MAX_SLOWMODE_SECONDS, seconds));
      if (chActions && typeof chActions.updateSlowmode === "function") {
        const r = chActions.updateSlowmode(String(channelId), clamped);
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else if (chActions && typeof chActions.editChannel === "function") {
        const r = chActions.editChannel(String(channelId), { rateLimitPerUser: clamped });
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else if (chActions && typeof chActions.setChannelRateLimitPerUser === "function") {
        const r = chActions.setChannelRateLimitPerUser(String(channelId), clamped);
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else {
        sendBotNotice(channelId, "Channel slowmode action not available on this build.");
        return;
      }
      sendBotNotice(channelId, `Set channel slowmode to **${clamped}s**.`);
    } catch (e) {
      sendBotNotice(channelId, "Failed to set slowmode (check Manage Channels permission).");
    }
  };

  const runLockChannel = async (channelId, lock) => {
    try {
      const channelStore = getChannelStore();
      const chActions = getChannelActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;
      if (!guildId) {
        sendBotNotice(channelId, "Lock/unlock only works inside a server channel.");
        return;
      }
      if (!hasChannelPermission("MANAGE_ROLES", currentChannel)) {
        sendBotNotice(channelId, "Missing Manage Roles permission for `.lock`/`.unlock`.");
        return;
      }
      const permsObj = safeFindByProps("SEND_MESSAGES");
      const sendPerm = permsObj && permsObj.SEND_MESSAGES ? permsObj.SEND_MESSAGES : BigInt(2048);
      const overwritePayload = lock
        ? { id: guildId, type: 0, allow: 0, deny: String(sendPerm) }
        : { id: guildId, type: 0, allow: String(sendPerm), deny: 0 };

      if (chActions && typeof chActions.overwritePermissions === "function") {
        const r = chActions.overwritePermissions(String(channelId), overwritePayload);
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else {
        sendBotNotice(channelId, "Permission overwrite action not available on this build.");
        return;
      }
      sendBotNotice(channelId, lock ? "Channel locked for @everyone." : "Channel unlocked for @everyone.");
    } catch (e) {
      sendBotNotice(channelId, "Failed to update channel lock (check permissions).");
    }
  };

  const runRoleColor = async (channelId, roleId, hexColor) => {
    try {
      const channelStore = getChannelStore();
      const roleActions = getRoleActions();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;
      if (!guildId) {
        sendBotNotice(channelId, "`.rolecolor` only works inside a server.");
        return;
      }
      if (!hasChannelPermission("MANAGE_ROLES", currentChannel)) {
        sendBotNotice(channelId, "Missing Manage Roles permission for `.rolecolor`.");
        return;
      }
      const cleanHex = hexColor.replace(/^#/, "");
      if (!/^[0-9a-fA-F]{6}$/.test(cleanHex)) {
        sendBotNotice(channelId, "Usage: `.rolecolor <roleId> <#RRGGBB>`");
        return;
      }
      const colorInt = parseInt(cleanHex, 16);
      if (roleActions && typeof roleActions.updateRole === "function") {
        const r = roleActions.updateRole(guildId, String(roleId), { color: colorInt });
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else if (roleActions && typeof roleActions.patchRole === "function") {
        const r = roleActions.patchRole(guildId, String(roleId), { color: colorInt });
        if (r && typeof r.catch === "function") await r.catch(() => {});
      } else {
        sendBotNotice(channelId, "Role action module not available on this build.");
        return;
      }
      sendBotNotice(channelId, `Updated role ${roleId} color to **#${cleanHex.toUpperCase()}**.`);
    } catch (e) {
      sendBotNotice(channelId, "Failed to update role color (check Manage Roles permission).");
    }
  };

  const runUserInfo = (channelId, targetUserId) => {
    try {
      const userStore = getUserStore();
      const u = userStore && typeof userStore.getUser === "function" ? userStore.getUser(targetUserId) : null;
      const username = (u && (u.username || u.globalName)) || "Unknown";
      const created = snowflakeToDate(targetUserId);
      sendBotNotice(
        channelId,
        `**User Info:**\n• User: **${username}** (\`${targetUserId}\`)\n• Created: **${created}**\n• Bot: **${Boolean(u && u.bot)}**`
      );
    } catch (e) {
      sendBotNotice(channelId, "Could not load user info.");
    }
  };

  const runAvatarLookup = (channelId, targetUserId) => {
    try {
      const userStore = getUserStore();
      const u = userStore && typeof userStore.getUser === "function" ? userStore.getUser(targetUserId) : null;
      if (u && typeof u.getAvatarURL === "function") {
        const url = u.getAvatarURL(undefined, 1024, true);
        if (url) {
          sendBotNotice(channelId, `Avatar for \`${targetUserId}\`: ${url}`);
          return;
        }
      }
      if (u && u.avatar) {
        sendBotNotice(channelId, `https://cdn.discordapp.com/avatars/${targetUserId}/${u.avatar}.png?size=1024`);
        return;
      }
      sendBotNotice(channelId, `No avatar URL found for \`${targetUserId}\`.`);
    } catch (e) {
      sendBotNotice(channelId, "Could not fetch avatar.");
    }
  };

  const runServerInfo = (channelId) => {
    try {
      const channelStore = getChannelStore();
      const guildStore = getGuildStore();
      const guildChannelsStore = getGuildChannelsStore();
      const currentChannel = channelStore && channelStore.getChannel ? channelStore.getChannel(channelId) : null;
      const guildId = currentChannel && currentChannel.guild_id ? String(currentChannel.guild_id) : null;
      if (!guildId) {
        sendBotNotice(channelId, "Not in a server channel.");
        return;
      }
      const g = guildStore && typeof guildStore.getGuild === "function" ? guildStore.getGuild(guildId) : null;
      const chMap = guildChannelsStore && typeof guildChannelsStore.getChannels === "function" ? guildChannelsStore.getChannels(guildId) : null;
      const selectableCount = chMap && Array.isArray(chMap.SELECTABLE) ? chMap.SELECTABLE.length : 0;
      const vocalCount = chMap && Array.isArray(chMap.VOCAL) ? chMap.VOCAL.length : 0;
      sendBotNotice(
        channelId,
        `**Server Info:**\n• Name: **${(g && g.name) || "Unknown"}** (\`${guildId}\`)\n• Owner ID: \`${(g && g.ownerId) || "Unknown"}\`\n• Created: **${snowflakeToDate(guildId)}**\n• Channels: **${selectableCount} text / ${vocalCount} voice**`
      );
    } catch (e) {
      sendBotNotice(channelId, "Could not load server info.");
    }
  };

  const runReadAll = (channelId) => {
    try {
      const readMod = getReadStateActions();
      if (readMod && typeof readMod.bulkAck === "function") {
        readMod.bulkAck([]);
        sendBotNotice(channelId, "Marked channels/guilds as read.");
      } else if (readMod && typeof readMod.ackChannel === "function") {
        readMod.ackChannel(String(channelId));
        sendBotNotice(channelId, "Marked current channel as read.");
      } else {
        sendBotNotice(channelId, "Read-state action not available on this build.");
      }
    } catch (e) {
      sendBotNotice(channelId, "Could not mark as read.");
    }
  };

  const sendSbHelp = (channelId) => {
    const lines = [
      "**SB Utility Suite — Commands:**",
      "• `.mimic` / `.mockmimic` / `.reverse` / `.parrot` / `.unmimic` — Mimics & auto-reply",
      "• `.setemoji` / `.reactall` / `.spellreact` / `.reactword` — Auto-reacts",
      `• \`.style <${VALID_STYLES.join("|")}>\`` + " / `.stylestop` / `.autocorrect` — Text formatting",
      "• `.snipe` / `.editsnipe` / `.ghostping` / `.afk` / `.trigger` — Snipes, AFK & triggers",
      "• `.userinfo` / `.av` / `.serverinfo` / `.pin` / `.unpin` / `.readall` — Info & utilities",
      `• \`.purge <1-${MAX_PURGE_LIMIT}>\` / \`.spam <1-${MAX_SPAM_LIMIT}>\` / \`.bomb\` / \`.faketype\` / \`.ghostmsg\` / \`.fakesystem\``,
      "• `.vcshuffle` / `.vckick` / `.vcmute` / `.vcdeafen` / `.nick` / `.slowmode` / `.lock` / `.unlock` / `.rolecolor`",
      "• `.autodelete <on|off>` / `.stopall` / `.sbhelp`"
    ];
    sendBotNotice(channelId, lines.join("\n"));
  };

  const handleCommand = (msg, channelId, messageId, trimmed, lower, effectiveMyId) => {
    const spaceIdx = trimmed.indexOf(" ");
    const cmd = (spaceIdx === -1 ? lower : lower.slice(0, spaceIdx)).trim();
    const argText = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();
    const argLower = argText.toLowerCase();

    if (cmd === ".sbhelp") {
      sendSbHelp(channelId);
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".autodelete") {
      if (argLower === "off" || argLower === "false") {
        autoDeleteCommands = false;
        sendBotNotice(channelId, "Command auto-delete turned **OFF**.");
      } else {
        autoDeleteCommands = true;
        sendBotNotice(channelId, "Command auto-delete turned **ON**.");
        deleteCommandIfEnabled(channelId, messageId);
      }
      return true;
    }

    if (cmd === ".stopall") {
      deleteCommandIfEnabled(channelId, messageId);
      runStopAll(channelId);
      return true;
    }

    if (cmd === ".snipe") {
      deleteCommandIfEnabled(channelId, messageId);
      const lastDel = snipedDeletes.get(String(channelId));
      if (!lastDel) {
        sendBotNotice(channelId, "No deleted message cached in this channel.");
      } else {
        sendBotNotice(channelId, `**Sniped Delete** from **${lastDel.author}** (\`${lastDel.authorId}\`):\n${lastDel.content || "*[empty/attachment]*"}`);
      }
      return true;
    }

    if (cmd === ".editsnipe") {
      deleteCommandIfEnabled(channelId, messageId);
      const lastEdit = snipedEdits.get(String(channelId));
      if (!lastEdit) {
        sendBotNotice(channelId, "No edited message cached in this channel.");
      } else {
        sendBotNotice(channelId, `**Sniped Edit** by **${lastEdit.author}**:\nBefore: ${lastEdit.before || "*[empty]*"}\nAfter: ${lastEdit.after || "*[empty]*"}`);
      }
      return true;
    }

    if (cmd === ".ghostping") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        sendBotNotice(channelId, "Usage: `.ghostping @user`");
      } else {
        sendRawMessage(channelId, `<@${ids[0]}>`).then((sent) => {
          const sentId = (sent && sent.body && sent.body.id) || (sent && sent.id);
          if (sentId) deleteMessageSafe(channelId, String(sentId), 150);
        });
      }
      return true;
    }

    if (cmd === ".afkoff") {
      deleteCommandIfEnabled(channelId, messageId);
      afkConfig = null;
      afkNotifiedUsers.clear();
      sendBotNotice(channelId, "AFK mode disabled.");
      return true;
    }

    if (cmd === ".afk") {
      deleteCommandIfEnabled(channelId, messageId);
      afkConfig = { reason: argText || "AFK" };
      afkNotifiedUsers.clear();
      sendBotNotice(channelId, `AFK enabled: **${afkConfig.reason}**`);
      return true;
    }

    if (cmd === ".triggerstop") {
      deleteCommandIfEnabled(channelId, messageId);
      triggerConfig = null;
      sendBotNotice(channelId, "Trigger reply stopped.");
      return true;
    }

    if (cmd === ".trigger") {
      deleteCommandIfEnabled(channelId, messageId);
      const parts = argText.split("|");
      const word = (parts[0] || "").trim().toLowerCase();
      const reply = parts.slice(1).join("|").trim();
      if (!word || !reply) {
        sendBotNotice(channelId, "Usage: `.trigger <word> | <reply>` — Stop with `.triggerstop`.");
      } else {
        triggerConfig = { word, reply };
        sendBotNotice(channelId, `Trigger set for **${word}**.`);
      }
      return true;
    }

    if (cmd === ".reactwordstop") {
      deleteCommandIfEnabled(channelId, messageId);
      reactWordConfig = null;
      sendBotNotice(channelId, "Word auto-react stopped.");
      return true;
    }

    if (cmd === ".reactword") {
      deleteCommandIfEnabled(channelId, messageId);
      const m = argText.match(/^(\S+)\s+([\s\S]+)$/);
      const parsed = m ? parseEmojiList(m[2]) : [];
      if (!m || parsed.length === 0) {
        sendBotNotice(channelId, "Usage: `.reactword <word> <emoji>` — Stop with `.reactwordstop`.");
      } else {
        reactWordConfig = { word: m[1].toLowerCase(), emoji: parsed[0] };
        sendBotNotice(channelId, `Reacting with ${parsed[0].label} on word **${m[1]}**.`);
      }
      return true;
    }

    if (cmd === ".userinfo") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      const targetId = ids[0] || effectiveMyId;
      if (!targetId) {
        sendBotNotice(channelId, "Could not resolve user ID.");
      } else {
        runUserInfo(channelId, targetId);
      }
      return true;
    }

    if (cmd === ".av") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      const targetId = ids[0] || effectiveMyId;
      if (!targetId) {
        sendBotNotice(channelId, "Could not resolve user ID.");
      } else {
        runAvatarLookup(channelId, targetId);
      }
      return true;
    }

    if (cmd === ".serverinfo") {
      deleteCommandIfEnabled(channelId, messageId);
      runServerInfo(channelId);
      return true;
    }

    if (cmd === ".pin") {
      deleteCommandIfEnabled(channelId, messageId);
      const cleanId = argText.replace(/\D/g, "") || null;
      runPinAction(channelId, cleanId, true);
      return true;
    }

    if (cmd === ".unpin") {
      deleteCommandIfEnabled(channelId, messageId);
      const cleanId = argText.replace(/\D/g, "") || null;
      runPinAction(channelId, cleanId, false);
      return true;
    }

    if (cmd === ".readall") {
      deleteCommandIfEnabled(channelId, messageId);
      runReadAll(channelId);
      return true;
    }

    if (cmd === ".vckick") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        sendBotNotice(channelId, "Usage: `.vckick @user`");
      } else {
        runVcKick(channelId, ids[0]);
      }
      return true;
    }

    if (cmd === ".vcmute") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        sendBotNotice(channelId, "Usage: `.vcmute @user`");
      } else {
        runVcMuteOrDeafen(channelId, ids[0], "mute");
      }
      return true;
    }

    if (cmd === ".vcdeafen") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        sendBotNotice(channelId, "Usage: `.vcdeafen @user`");
      } else {
        runVcMuteOrDeafen(channelId, ids[0], "deafen");
      }
      return true;
    }

    if (cmd === ".slowmode") {
      deleteCommandIfEnabled(channelId, messageId);
      const secs = parseInt(argText, 10);
      if (!argText || Number.isNaN(secs)) {
        sendBotNotice(channelId, `Usage: \`.slowmode <0-${MAX_SLOWMODE_SECONDS}>\``);
      } else {
        runSlowmode(channelId, secs);
      }
      return true;
    }

    if (cmd === ".lock") {
      deleteCommandIfEnabled(channelId, messageId);
      runLockChannel(channelId, true);
      return true;
    }

    if (cmd === ".unlock") {
      deleteCommandIfEnabled(channelId, messageId);
      runLockChannel(channelId, false);
      return true;
    }

    if (cmd === ".rolecolor") {
      deleteCommandIfEnabled(channelId, messageId);
      const parts = argText.trim().split(/\s+/);
      if (parts.length < 2) {
        sendBotNotice(channelId, "Usage: `.rolecolor <roleId> <#RRGGBB>`");
      } else {
        runRoleColor(channelId, parts[0], parts[1]);
      }
      return true;
    }

    if (cmd === ".unmimic") {
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length > 0) {
        for (const id of ids) {
          mimicTargetIds.delete(id);
          mockMimicIds.delete(id);
          reverseMimicIds.delete(id);
        }
        sendBotNotice(channelId, `Removed ${ids.join(", ")} from active mimics.`);
      } else {
        mimicTargetIds.clear();
        mockMimicIds.clear();
        reverseMimicIds.clear();
        sendBotNotice(channelId, "All mimics stopped.");
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".mimic") {
      if (!argText || argLower === "clear" || argLower === "stop") {
        mimicTargetIds.clear();
        sendBotNotice(channelId, "Word-for-word mimic stopped for all users.");
        deleteCommandIfEnabled(channelId, messageId);
        return true;
      }
      if (argLower === "list") {
        sendBotNotice(
          channelId,
          `Normal mimic: ${mimicTargetIds.size ? Array.from(mimicTargetIds).join(", ") : "none"}\n` +
          `Mock mimic: ${mockMimicIds.size ? Array.from(mockMimicIds).join(", ") : "none"}\n` +
          `Reverse mimic: ${reverseMimicIds.size ? Array.from(reverseMimicIds).join(", ") : "none"}`
        );
        deleteCommandIfEnabled(channelId, messageId);
        return true;
      }
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length > 0) {
        const isRemoving = /^(remove|stop|del|delete)\b/i.test(argText);
        if (isRemoving) {
          for (const id of ids) mimicTargetIds.delete(id);
          sendBotNotice(channelId, `Removed ${ids.join(", ")} from mimic.`);
        } else {
          for (const id of ids) {
            if (id !== effectiveMyId) mimicTargetIds.add(id);
          }
          sendBotNotice(channelId, `Mimicking (${mimicTargetIds.size}): ${Array.from(mimicTargetIds).join(", ")}`);
        }
      } else {
        mimicTargetIds.clear();
        sendBotNotice(channelId, "Mimic stopped for all users.");
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".mockmimicstop") {
      mockMimicIds.clear();
      sendBotNotice(channelId, "Mock mimic stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".mockmimic") {
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        mockMimicIds.clear();
        sendBotNotice(channelId, "Mock mimic stopped.");
      } else {
        for (const id of ids) {
          if (id !== effectiveMyId) mockMimicIds.add(id);
        }
        sendBotNotice(channelId, `Mock-mimicking: ${Array.from(mockMimicIds).join(", ")}`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".reversestop") {
      reverseMimicIds.clear();
      sendBotNotice(channelId, "Reverse mimic stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".reverse") {
      const ids = extractAllTargetIds(msg, trimmed);
      if (ids.length === 0) {
        reverseMimicIds.clear();
        sendBotNotice(channelId, "Reverse mimic stopped.");
      } else {
        for (const id of ids) {
          if (id !== effectiveMyId) reverseMimicIds.add(id);
        }
        sendBotNotice(channelId, `Reverse-mimicking: ${Array.from(reverseMimicIds).join(", ")}`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".parrotstop") {
      parrotConfig = null;
      sendBotNotice(channelId, "Parrot auto-reply stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".parrot") {
      const ids = extractAllTargetIds(msg, trimmed);
      const replyText = argText.replace(/<@!?\d+>/g, "").replace(/^\d{15,22}\s*/, "").trim();
      if (ids.length === 0 || !replyText) {
        sendBotNotice(channelId, "Usage: `.parrot @user <reply message>` — Stop with `.parrotstop`.");
      } else {
        parrotConfig = { userId: ids[0], replyText };
        sendBotNotice(channelId, `Auto-replying to ${ids[0]} with: "${replyText}"`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".emojistop") {
      selfEmojis = [];
      sendBotNotice(channelId, "Self auto-react stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".setemoji") {
      const parsedList = parseEmojiList(argText);
      if (parsedList.length === 0) {
        sendBotNotice(channelId, "Usage: `.setemoji <emoji1> <emoji2> ...` — Stop with `.emojistop`.");
      } else {
        selfEmojis = parsedList;
        sendBotNotice(channelId, `Self auto-react order set: ${parsedList.map((e) => e.label).join(" ")}`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".reactallstop") {
      reactAllEmoji = null;
      sendBotNotice(channelId, "Everyone auto-react stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".reactall") {
      const parsedList = parseEmojiList(argText);
      if (parsedList.length === 0) {
        sendBotNotice(channelId, "Usage: `.reactall <emoji>` — Stop with `.reactallstop`.");
      } else {
        reactAllEmoji = parsedList[0];
        sendBotNotice(channelId, `Auto-reacting to everyone else with ${reactAllEmoji.label}.`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".spellreactstop") {
      spellReactConfig = null;
      sendBotNotice(channelId, "Spell-react stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".spellreact") {
      const ids = extractAllTargetIds(msg, trimmed);
      const word = argText.replace(/<@!?\d+>/g, "").replace(/^\d{15,22}\s*/, "").trim();
      const emojis = buildSpellEmojis(word);
      if (ids.length === 0 || emojis.length === 0) {
        sendBotNotice(channelId, "Usage: `.spellreact @user <word>` — Stop with `.spellreactstop`.");
      } else {
        spellReactConfig = { userId: ids[0], word, emojis };
        sendBotNotice(
          channelId,
          `Spelling **${word}** (${emojis.map((e) => e.label).join(" ")}) on messages from ${ids[0]}.`
        );
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".stylestop") {
      activeTextStyle = null;
      sendBotNotice(channelId, "Text style reset to normal.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".style") {
      if (!argLower || !VALID_STYLES.includes(argLower)) {
        sendBotNotice(channelId, `Available styles: \`${VALID_STYLES.join("`, `")}\`\nStop with \`.stylestop\`.`);
      } else {
        activeTextStyle = argLower;
        sendBotNotice(channelId, `Text style set to **${activeTextStyle}**. Stop with \`.stylestop\`.`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".autocorrectstop") {
      autocorrectRule = null;
      sendBotNotice(channelId, "Autocorrect trap stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".autocorrect") {
      const acMatch = argText.match(/^(\S+)\s+([\s\S]+)$/);
      if (!acMatch) {
        sendBotNotice(channelId, "Usage: `.autocorrect <word> <replacement>` — Stop with `.autocorrectstop`.");
      } else {
        autocorrectRule = { word: acMatch[1], replacement: acMatch[2] };
        sendBotNotice(channelId, `Autocorrect set: "${acMatch[1]}" -> "${acMatch[2]}".`);
      }
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".faketypestop") {
      stopFakeTyping();
      sendBotNotice(channelId, "Ghost typing stopped.");
      deleteCommandIfEnabled(channelId, messageId);
      return true;
    }

    if (cmd === ".faketype") {
      deleteCommandIfEnabled(channelId, messageId);
      startFakeTyping(channelId);
      return true;
    }

    if (cmd === ".ghostmsg") {
      deleteCommandIfEnabled(channelId, messageId);
      setTimeout(() => sendRawMessage(channelId, "_ _"), 180);
      return true;
    }

    if (cmd === ".fakesystem") {
      deleteCommandIfEnabled(channelId, messageId);
      if (!argText) {
        sendBotNotice(channelId, "Usage: `.fakesystem <message>`");
      } else {
        setTimeout(() => {
          sendRawMessage(channelId, `\`\`\`ansi\n\u001b[1;31m[SYSTEM NOTICE]\u001b[0m ${argText}\n\`\`\``);
        }, 180);
      }
      return true;
    }

    if (cmd === ".bomb") {
      const bombMatch = argText.match(/^(\d+)\s+([\s\S]+)$/);
      if (!bombMatch) {
        deleteCommandIfEnabled(channelId, messageId);
        sendBotNotice(channelId, `Usage: \`.bomb <1-${MAX_BOMB_SECONDS}> <message>\``);
        return true;
      }
      runBombCountdown(channelId, parseInt(bombMatch[1], 10), bombMatch[2], messageId);
      return true;
    }

    if (cmd === ".purgestop") {
      deleteCommandIfEnabled(channelId, messageId);
      if (activePurgeJob) {
        activePurgeJob.cancelled = true;
        activePurgeJob = null;
        sendBotNotice(channelId, "Purge cancelled.");
      } else {
        sendBotNotice(channelId, "No active purge to cancel.");
      }
      return true;
    }

    if (cmd === ".purge") {
      const count = parseInt(argText, 10);
      if (!argText || Number.isNaN(count) || count < 1) {
        deleteCommandIfEnabled(channelId, messageId);
        sendBotNotice(channelId, `Usage: \`.purge <1-${MAX_PURGE_LIMIT}>\` — Stop with \`.purgestop\`.`);
        return true;
      }
      runPurge(channelId, effectiveMyId, count, messageId);
      return true;
    }

    if (cmd === ".spamstop") {
      deleteCommandIfEnabled(channelId, messageId);
      if (activeSpamJob) {
        activeSpamJob.cancelled = true;
        activeSpamJob = null;
        sendBotNotice(channelId, "Spam stopped.");
      } else {
        sendBotNotice(channelId, "No active spam loop to stop.");
      }
      return true;
    }

    if (cmd === ".spam") {
      const spamMatch = argText.match(/^(\d+)\s+([\s\S]+)$/);
      if (!spamMatch) {
        deleteCommandIfEnabled(channelId, messageId);
        sendBotNotice(channelId, `Usage: \`.spam <1-${MAX_SPAM_LIMIT}> <message>\` — Stop with \`.spamstop\`.`);
        return true;
      }
      const count = parseInt(spamMatch[1], 10);
      const spamText = spamMatch[2];
      if (Number.isNaN(count) || count < 1 || !spamText) {
        deleteCommandIfEnabled(channelId, messageId);
        sendBotNotice(channelId, `Usage: \`.spam <1-${MAX_SPAM_LIMIT}> <message>\` — Stop with \`.spamstop\`.`);
        return true;
      }
      runSpam(channelId, count, spamText, messageId);
      return true;
    }

    if (cmd === ".vcshuffle") {
      deleteCommandIfEnabled(channelId, messageId);
      runVcShuffle(channelId, effectiveMyId);
      return true;
    }

    if (cmd === ".nick") {
      deleteCommandIfEnabled(channelId, messageId);
      const ids = extractAllTargetIds(msg, trimmed);
      const newNick = argText.replace(/<@!?\d+>/g, "").replace(/^\d{15,22}\s*/, "").trim();
      if (ids.length === 0 || !newNick) {
        sendBotNotice(channelId, "Usage: `.nick @user <new nickname>`");
      } else {
        runNicknameChange(channelId, ids[0], newNick);
      }
      return true;
    }

    return false;
  };

  const onMessageCreate = (event) => {
    try {
      if (!event) return;
      const msg = event.message || event;
      if (!msg) return;

      const nonce = msg.nonce ? String(msg.nonce) : null;
      const messageId = msg.id ? String(msg.id) : null;
      const channelId = String(event.channelId || msg.channel_id || msg.channelId || "");

      if (!event.optimistic && nonce && messageId && pendingBombs.has(nonce)) {
        const bombJob = pendingBombs.get(nonce);
        pendingBombs.delete(nonce);
        executeBombTimer(bombJob.channelId || channelId, messageId, bombJob.seconds, bombJob.text);
        return;
      }

      if (event.optimistic) return;

      const authorObj = msg.author || {};
      const authorId = authorObj.id ? String(authorObj.id) : null;
      if (authorObj.bot || authorId === "1") return;

      const content = typeof msg.content === "string" ? msg.content : "";
      const trimmed = content.trim();
      const lower = trimmed.toLowerCase();
      const myId = getCurrentUserId();

      const isOwnMsg = Boolean(
        (myId && authorId === myId) ||
        (!myId && authorId && !authorObj.bot)
      );

      if (isOwnMsg && !cachedUserId && authorId) {
        cachedUserId = authorId;
      }
      const effectiveMyId = myId || cachedUserId;

      if (!channelId) return;

      if (isOwnMsg && trimmed.startsWith(".")) {
        if (messageId && addBoundedId(seenMessageIds, messageId)) return;
        const handled = handleCommand(msg, channelId, messageId, trimmed, lower, effectiveMyId);
        if (handled) return;
      }

      if (isOwnMsg) {
        if (afkConfig && !trimmed.startsWith(".")) {
          afkConfig = null;
          afkNotifiedUsers.clear();
        }
        if (selfEmojis.length > 0 && messageId) {
          if (!addBoundedId(seenMessageIds, messageId)) {
            reactOrderedToMessage(channelId, messageId, selfEmojis, reactedSelfIds);
          }
        }
        return;
      }

      if (authorId && authorId !== effectiveMyId) {
        if (messageId && addBoundedId(seenMessageIds, messageId)) return;

        if (afkConfig && effectiveMyId && !afkNotifiedUsers.has(authorId)) {
          const pingedMe =
            content.includes(`<@${effectiveMyId}>`) ||
            content.includes(`<@!${effectiveMyId}>`) ||
            (Array.isArray(msg.mentions) && msg.mentions.some((m) => m && String(m.id) === effectiveMyId));
          if (pingedMe) {
            afkNotifiedUsers.add(authorId);
            setTimeout(() => sendRawMessage(channelId, `AFK: ${afkConfig.reason}`), 180);
          }
        }

        if (triggerConfig && content.toLowerCase().includes(triggerConfig.word)) {
          setTimeout(() => sendRawMessage(channelId, triggerConfig.reply), 200);
        }

        if (reactWordConfig && content.toLowerCase().includes(reactWordConfig.word) && messageId) {
          reactOrderedToMessage(channelId, messageId, [reactWordConfig.emoji], reactedOtherIds);
        }

        if (content.length > 0) {
          if (mimicTargetIds.has(authorId)) {
            setTimeout(() => sendRawMessage(channelId, content), 150);
          }
          if (mockMimicIds.has(authorId)) {
            setTimeout(() => sendRawMessage(channelId, toMockingCaps(content)), 150);
          }
          if (reverseMimicIds.has(authorId)) {
            setTimeout(() => sendRawMessage(channelId, toReversedText(content)), 150);
          }
        }

        if (parrotConfig && parrotConfig.userId === authorId && messageId) {
          const chObj = getChannelStore() && getChannelStore().getChannel ? getChannelStore().getChannel(channelId) : null;
          const guildId = msg.guild_id || (chObj && chObj.guild_id);
          const ref = {
            message_id: messageId,
            channel_id: channelId,
            fail_if_not_exists: false
          };
          if (guildId) ref.guild_id = String(guildId);
          setTimeout(() => sendRawMessage(channelId, parrotConfig.replyText, { messageReference: ref }), 180);
        }

        if (spellReactConfig && spellReactConfig.userId === authorId && messageId) {
          reactOrderedToMessage(channelId, messageId, spellReactConfig.emojis, spellReactedIds);
        }

        if (reactAllEmoji && messageId) {
          reactOrderedToMessage(channelId, messageId, [reactAllEmoji], reactedOtherIds);
        }
      }
    } catch (e) {}
  };

  const onMessageDelete = (event) => {
    try {
      if (!event) return;
      const chId = String(event.channelId || event.channel_id || "");
      const msgId = event.id ? String(event.id) : null;
      if (!chId) return;

      const cached = event.message || null;
      const authorObj = (cached && cached.author) || {};
      setBoundedMap(snipedDeletes, chId, {
        messageId: msgId,
        author: authorObj.username || authorObj.global_name || "Unknown",
        authorId: authorObj.id ? String(authorObj.id) : "Unknown",
        content: cached && typeof cached.content === "string" ? cached.content : "[message deleted]"
      });
    } catch (e) {}
  };

  const onMessageUpdate = (event) => {
    try {
      if (!event) return;
      const msg = event.message || event;
      const chId = String(event.channelId || msg.channel_id || msg.channelId || "");
      const msgId = msg.id ? String(msg.id) : null;
      if (!chId || !msgId) return;

      const prev = snipedEdits.get(chId);
      const authorObj = msg.author || {};
      const nextContent = typeof msg.content === "string" ? msg.content : "";
      const prevContent = prev && prev.messageId === msgId ? prev.after : (event.oldContent || "");

      if (prevContent && prevContent !== nextContent) {
        setBoundedMap(snipedEdits, chId, {
          messageId: msgId,
          author: authorObj.username || authorObj.global_name || (prev && prev.author) || "Unknown",
          before: prevContent,
          after: nextContent
        });
      } else {
        setBoundedMap(snipedEdits, chId, {
          messageId: msgId,
          author: authorObj.username || authorObj.global_name || "Unknown",
          before: prevContent,
          after: nextContent
        });
      }
    } catch (e) {}
  };

  const cleanupListeners = () => {
    if (typeof sendPatchUnpatch === "function") {
      try {
        sendPatchUnpatch();
      } catch (e) {}
      sendPatchUnpatch = null;
    }

    while (detachFns.length > 0) {
      const fn = detachFns.pop();
      try {
        fn();
      } catch (e) {}
    }
  };

  const attachListener = () => {
    cleanupListeners();
    attachSendMessageInterceptor();

    const dispatcher = getDispatcher();
    if (dispatcher && typeof dispatcher.subscribe === "function") {
      dispatcher.subscribe("MESSAGE_CREATE", onMessageCreate);
      dispatcher.subscribe("MESSAGE_DELETE", onMessageDelete);
      dispatcher.subscribe("MESSAGE_UPDATE", onMessageUpdate);
      detachFns.push(() => {
        try {
          if (typeof dispatcher.unsubscribe === "function") {
            dispatcher.unsubscribe("MESSAGE_CREATE", onMessageCreate);
            dispatcher.unsubscribe("MESSAGE_DELETE", onMessageDelete);
            dispatcher.unsubscribe("MESSAGE_UPDATE", onMessageUpdate);
          }
        } catch (e) {}
      });
    }

    const ub = getUnbound();
    if (ub && ub.api && ub.api.flux && typeof ub.api.flux.on === "function") {
      ub.api.flux.on("MESSAGE_CREATE", onMessageCreate);
      ub.api.flux.on("MESSAGE_DELETE", onMessageDelete);
      ub.api.flux.on("MESSAGE_UPDATE", onMessageUpdate);
      detachFns.push(() => {
        try {
          if (typeof ub.api.flux.off === "function") {
            ub.api.flux.off("MESSAGE_CREATE", onMessageCreate);
            ub.api.flux.off("MESSAGE_DELETE", onMessageDelete);
            ub.api.flux.off("MESSAGE_UPDATE", onMessageUpdate);
          }
        } catch (e) {}
      });
    }
  };

  const start = () => {
    if (started) return;
    started = true;
    attachListener();
  };

  const stop = () => {
    try {
      started = false;
      runStopAll(null);
      seenMessageIds.clear();
      styledMessageIds.clear();
      reactedSelfIds.clear();
      reactedOtherIds.clear();
      spellReactedIds.clear();
      snipedDeletes.clear();
      snipedEdits.clear();
      cleanupListeners();
    } catch (e) {}
  };

  const pluginExports = {
    start,
    stop,
    onLoad: start,
    onUnload: stop
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = pluginExports;
  }

  if (typeof globalThis !== "undefined") {
    globalThis.start = start;
    globalThis.stop = stop;
    globalThis.onLoad = start;
    globalThis.onUnload = stop;
  }

  return pluginExports;
})();