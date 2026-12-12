const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Events,
  MessageFlags,
  PermissionsBitField
} = require("discord.js");

const config = require("./config");
const { db, statements } = require("./database");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

function amountToMillions(input) {
  const normalized = String(input).trim().toUpperCase().replace(/[,\s]/g, "");
  const match = normalized.match(/^(\d+(?:\.\d+)?)(M|B)?$/);
  if (!match) throw new Error("Use an amount like 500M, 750M, 1B or 1.5B.");

  const value = Number(match[1]);
  const rawMillions = value * (match[2] === "B" ? 1000 : 1);
  const millions = Math.round(rawMillions * 1e6) / 1e6; // avoid float error, e.g. 1.1B

  if (!Number.isSafeInteger(millions)) {
    throw new Error("Amount must be a whole number of millions.");
  }
  if (millions < config.minSellMillions) {
    throw new Error(`Minimum selling amount is ${config.minSellMillions}M.`);
  }
  if (millions > config.maxSellBillions * 1000) {
    throw new Error(`Maximum selling amount is ${config.maxSellBillions}B.`);
  }
  return millions;
}

function formatAmount(millions) {
  return millions % 1000 === 0 ? `${millions / 1000}B` : `${millions}M`;
}

function estimateUsd(millions) {
  return (config.ratePerB * millions / 1000).toFixed(2);
}

function isAuthorizedAdmin(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionsBitField.Flags.Administrator)) return true;
  return Boolean(config.adminRoleId && member.roles?.cache?.has(config.adminRoleId));
}

function makePanelEmbed() {
  return new EmbedBuilder()
    .setTitle("AutoSeller")
    .setColor(0x5865F2)
    .setDescription(
      "```Set your IGN and LTC address using Settings```\n\n" +
      "**Click Sell and use the exact command shown in the private reply**\n" +
      "**Pay from the same IGN you saved in Settings**\n" +
      "**Payout requests require admin verification and approval**\n" +
      `**Minimum ${config.minSellMillions}M**`
    )
    .addFields(
      { name: "Current Rate -", value: "```$" + config.ratePerB + " per 1B```", inline: false },
      { name: "Paid Out In -", value: "```Litecoin (LTC) & UPI```", inline: false },
      { name: "USD Balance -", value: "```221$```", inline: false },
      { name: "Max Sell -", value: "```" + config.maxSellBillions + "B```", inline: false }
    )
    .setFooter({ text: "AutoSell DONUT • Choose an option below" });
}

function panelComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("autosell:sell").setLabel("Sell").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("autosell:orders").setLabel("My orders").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("autosell:settings").setLabel("Settings").setStyle(ButtonStyle.Primary)
    )
  ];
}

function profileModal() {
  const modal = new ModalBuilder().setCustomId("autosell:profile-modal").setTitle("AutoSell Settings");
  const ign = new TextInputBuilder()
    .setCustomId("ign").setLabel("Minecraft IGN")
    .setPlaceholder("Your exact in-game username")
    .setStyle(TextInputStyle.Short).setMaxLength(16).setRequired(true);
  const edition = new TextInputBuilder()
    .setCustomId("edition").setLabel("Edition: Java or Bedrock")
    .setPlaceholder("Java or Bedrock")
    .setStyle(TextInputStyle.Short).setMaxLength(10).setRequired(true);
  const address = new TextInputBuilder()
    .setCustomId("ltc").setLabel("Litecoin (LTC) address")
    .setPlaceholder("Your public LTC receiving address")
    .setStyle(TextInputStyle.Short).setMaxLength(120).setRequired(true);
  modal.addComponents(
    new ActionRowBuilder().addComponents(ign),
    new ActionRowBuilder().addComponents(edition),
    new ActionRowBuilder().addComponents(address)
  );
  return modal;
}

function sellModal() {
  const modal = new ModalBuilder().setCustomId("autosell:sell-modal").setTitle("Create Sell Request");
  const amount = new TextInputBuilder()
    .setCustomId("amount")
    .setLabel(`Amount (min ${config.minSellMillions}M, max ${config.maxSellBillions}B)`)
    .setPlaceholder("Example: 500M or 1B")
    .setStyle(TextInputStyle.Short).setMaxLength(20).setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(amount));
  return modal;
}

function reviewButtons(orderId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`autosell:approve:${orderId}`).setLabel("Approve").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`autosell:reject:${orderId}`).setLabel("Reject").setStyle(ButtonStyle.Danger)
    )
  ];
}

async function sendDm(userId, content) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(content);
  } catch (error) {
    console.warn(`Could not DM user ${userId}: ${error.message}`);
  }
}

async function sendAdminReview(order, user) {
  const channel = await client.channels.fetch(config.adminChannelId).catch(() => null);
  if (!channel?.isTextBased()) throw new Error("Admin review channel is unavailable.");

  const embed = new EmbedBuilder()
    .setTitle(`New Sell Request #${order.id}`)
    .setColor(0xF0A020)
    .addFields(
      { name: "Seller", value: `${user} (\`${order.user_id}\`)`, inline: false },
      { name: "Minecraft IGN", value: `\`${order.ign}\` (${order.edition})`, inline: true },
      { name: "Amount", value: `\`${formatAmount(order.amount_m)}\``, inline: true },
      { name: "Estimated value", value: `\`$${order.estimated_usd} USD\``, inline: true },
      { name: "LTC address", value: `\`${order.ltc_address}\``, inline: false },
      { name: "Required verification", value: "Independently verify the in-game transaction before approving. Approval does not send LTC.", inline: false }
    )
    .setFooter({ text: `Order #${order.id} • Approval queues manual payout only` });

  await channel.send({ embeds: [embed], components: reviewButtons(order.id) });
}

const slashCommands = [
  new SlashCommandBuilder()
    .setName("autosell")
    .setDescription("Post the AutoSell DONUT seller panel")
    .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator),
  new SlashCommandBuilder()
    .setName("markpaid")
    .setDescription("Record a manually completed payout after verification")
    .addIntegerOption(option =>
      option.setName("order_id").setDescription("Order number").setRequired(true))
    .addStringOption(option =>
      option.setName("transaction_id").setDescription("Blockchain transaction ID").setRequired(true))
].map(command => command.toJSON());

client.once(Events.ClientReady, async readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);

  const rest = new REST({ version: "10" }).setToken(config.token);
  try {
    if (config.guildId) {
      await rest.put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: slashCommands });
      console.log("Guild slash commands registered.");
    } else {
      await rest.put(Routes.applicationCommands(config.clientId), { body: slashCommands });
      console.log("Global slash commands registered. Global commands can take time to appear.");
    }
  } catch (error) {
    console.error("Slash command registration failed:", error);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "autosell") {
        if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
          return interaction.reply({ content: "Only Discord administrators can post the panel.", flags: MessageFlags.Ephemeral });
        }
        return interaction.reply({ embeds: [makePanelEmbed()], components: panelComponents() });
      }

      if (interaction.commandName === "markpaid") {
        if (!isAuthorizedAdmin(interaction.member)) {
          return interaction.reply({ content: "Only authorized admins can use this command.", flags: MessageFlags.Ephemeral });
        }

        const orderId = interaction.options.getInteger("order_id");
        const txid = interaction.options.getString("transaction_id").trim();
        if (!/^[a-fA-F0-9]{32,100}$/.test(txid)) {
          return interaction.reply({ content: "Enter a valid-looking hexadecimal transaction ID.", flags: MessageFlags.Ephemeral });
        }

        const order = statements.getOrder.get(orderId);
        if (!order || order.status !== "APPROVED_MANUAL_PAYOUT") {
          return interaction.reply({ content: "Order not found or not awaiting manual payout.", flags: MessageFlags.Ephemeral });
        }

        const result = statements.markPaid.run({ id: orderId, txid });
        if (!result.changes) {
          return interaction.reply({ content: "Order status changed. Refresh and check the order.", flags: MessageFlags.Ephemeral });
        }
        await interaction.reply({ content: `Order #${orderId} marked as manually paid.`, flags: MessageFlags.Ephemeral });
        await sendDm(order.user_id, `Your AutoSell order **#${orderId}** has been marked paid. Transaction ID: \`${txid}\``);
      }
      return;
    }

    if (interaction.isButton()) {
      if (interaction.customId === "autosell:settings") {
        return interaction.showModal(profileModal());
      }

      if (interaction.customId === "autosell:sell") {
        if (!statements.getProfile.get(interaction.user.id)) {
          return interaction.reply({ content: "Set up your profile first using **Settings**.", flags: MessageFlags.Ephemeral });
        }
        return interaction.showModal(sellModal());
      }

      if (interaction.customId === "autosell:orders") {
        const orders = statements.getUserOrders.all(interaction.user.id);
        if (!orders.length) {
          return interaction.reply({ content: "You don't have any sell orders yet.", flags: MessageFlags.Ephemeral });
        }
        const embed = new EmbedBuilder().setTitle("My AutoSell Orders").setColor(0x5865F2);
        for (const order of orders) {
          embed.addFields({
            name: `Order #${order.id} • ${formatAmount(order.amount_m)}`,
            value: `Estimated value: **$${order.estimated_usd} USD**\nStatus: **${order.status}**` +
              (order.txid ? `\nTXID: \`${order.txid}\`` : ""),
            inline: false
          });
        }
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      }

      const reviewMatch = interaction.customId.match(/^autosell:(approve|reject):(\d+)$/);
      if (reviewMatch) {
        if (!isAuthorizedAdmin(interaction.member)) {
          return interaction.reply({ content: "Only authorized admins can review requests.", flags: MessageFlags.Ephemeral });
        }

        const action = reviewMatch[1];
        const orderId = Number(reviewMatch[2]);
        const order = statements.getOrder.get(orderId);
        if (!order || order.status !== "PENDING_ADMIN") {
          return interaction.reply({ content: "This request has already been reviewed or does not exist.", flags: MessageFlags.Ephemeral });
        }

        const approved = action === "approve";
        const status = approved ? "APPROVED_MANUAL_PAYOUT" : "REJECTED";
        const result = statements.reviewOrder.run({
          id: orderId,
          status,
          reviewed_by: interaction.user.id,
          reviewed_at: new Date().toISOString()
        });
        if (!result.changes) {
          return interaction.reply({ content: "Another admin already reviewed this order.", flags: MessageFlags.Ephemeral });
        }

        await interaction.update({
          content: approved
            ? "Approved. Payout is awaiting manual processing by the authorized operator."
            : "Request rejected.",
          embeds: interaction.message.embeds,
          components: []
        });

        await sendDm(order.user_id, approved
          ? `Your AutoSell order **#${orderId}** was approved. Payout is awaiting manual processing.`
          : `Your AutoSell order **#${orderId}** was rejected. Contact an admin if you need help.`);
      }
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId === "autosell:profile-modal") {
      const ign = interaction.fields.getTextInputValue("ign").trim();
      const editionRaw = interaction.fields.getTextInputValue("edition").trim().toLowerCase();
      const ltcAddress = interaction.fields.getTextInputValue("ltc").trim();

      if (!/^[A-Za-z0-9_]{3,16}$/.test(ign)) {
        return interaction.reply({ content: "That Minecraft IGN format doesn't look valid.", flags: MessageFlags.Ephemeral });
      }
      if (!["java", "bedrock"].includes(editionRaw)) {
        return interaction.reply({ content: "Edition must be Java or Bedrock.", flags: MessageFlags.Ephemeral });
      }
      if (ltcAddress.length < 20 || !/^(ltc1|L|M|3)/.test(ltcAddress)) {
        return interaction.reply({ content: "Please check your public Litecoin address format.", flags: MessageFlags.Ephemeral });
      }

      statements.saveProfile.run({
        user_id: interaction.user.id,
        ign,
        edition: editionRaw[0].toUpperCase() + editionRaw.slice(1),
        ltc_address: ltcAddress,
        updated_at: new Date().toISOString()
      });
      return interaction.reply({ content: "Your seller profile has been saved.", flags: MessageFlags.Ephemeral });
    }

    if (interaction.isModalSubmit() && interaction.customId === "autosell:sell-modal") {
      const profile = statements.getProfile.get(interaction.user.id);
      if (!profile) {
        return interaction.reply({ content: "Set up your profile first using **Settings**.", flags: MessageFlags.Ephemeral });
      }

      let amountM;
      try {
        amountM = amountToMillions(interaction.fields.getTextInputValue("amount"));
      } catch (error) {
        return interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
      }

      const estimatedUsd = estimateUsd(amountM);
      const insert = statements.createOrder.run({
        user_id: interaction.user.id,
        ign: profile.ign,
        edition: profile.edition,
        amount_m: amountM,
        estimated_usd: estimatedUsd,
        ltc_address: profile.ltc_address,
        created_at: new Date().toISOString()
      });
      const orderId = Number(insert.lastInsertRowid);
      const command = `/pay ${config.recipientIgn} ${formatAmount(amountM)}`;

      const privateEmbed = new EmbedBuilder()
        .setTitle("🍩 Your Sell Command")
        .setColor(0x5865F2)
        .setDescription(
          "Your sell request has been created.\n\n" +
          "**Execute this command in Donut SMP:**\n" +
          `\`\`\`${command}\`\`\`\n` +
          `**Order:** \`#${orderId}\`\n` +
          `**Selling:** \`${formatAmount(amountM)}\`\n` +
          `**Estimated value:** \`$${estimatedUsd} USD\`\n` +
          "**Status:** Awaiting admin verification"
        )
        .setFooter({ text: "Use only your saved IGN. Never share wallet private keys or recovery phrases." });

      await interaction.reply({ embeds: [privateEmbed], flags: MessageFlags.Ephemeral });

      const order = statements.getOrder.get(orderId);
      try {
        await sendAdminReview(order, interaction.user);
      } catch (error) {
        console.error("Could not send admin review:", error);
        await interaction.followUp({
          content: "Your request was saved, but the admin review channel could not be reached. Contact an admin.",
          flags: MessageFlags.Ephemeral
        });
      }
    }
  } catch (error) {
    console.error("Interaction error:", error);
    const payload = { content: "Something went wrong. Please contact an admin.", flags: MessageFlags.Ephemeral };
    if (interaction.isRepliable()) {
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(payload).catch(() => {});
      } else {
        await interaction.reply(payload).catch(() => {});
      }
    }
  }
});

process.on("unhandledRejection", error => console.error("Unhandled rejection:", error));
client.on(Events.Error, error => console.error("Client error:", error));
client.login(config.token).catch(error => {
  console.error("Discord login failed:", error.message);
  process.exit(1);
});

process.on("SIGINT", () => {
  client.destroy();
  db.close();
  process.exit(0);
});
process.on("SIGTERM", () => {
  client.destroy();
  db.close();
  process.exit(0);
});
