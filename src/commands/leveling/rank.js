import {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MessageFlags,
} from 'discord.js';
import { Command } from '#structures/classes/Command';
import { UserService } from '../../database/services/UserService.js';
import { LevelRewardsRepository } from '../../database/repositories/LevelRewardsRepository.js';
import { emoji } from '#utils/emoji';
import { formatDuration, formatXP } from '#utils';

function buildProgressBar(current, max, length = 10) {
  const safeMax = Math.max(1, max);
  const filled = Math.max(0, Math.min(length, Math.round((current / safeMax) * length)));
  return '▰'.repeat(filled) + '▱'.repeat(length - filled);
}

async function resolveRewardRole(ctx, level) {
  const rewards = LevelRewardsRepository.forLevel(ctx.guildId, level);
  const highestReward = rewards.at(-1);

  if (!highestReward || !ctx.guild) return null;

  return (
    ctx.guild.roles.cache.get(highestReward.role_id)
    ?? await ctx.guild.roles.fetch(highestReward.role_id).catch(() => null)
  );
}

export const command = new Command({
  name: 'rank',
  aliases: ['level', 'xp'],
  description: "View your or another user's rank card",
  usage: '[@user]',
  category: 'Leveling',
  cooldown: 5,
  slashData: new SlashCommandBuilder()
    .setName('rank')
    .setDescription("View your or another user's rank card")
    .addUserOption(o =>
      o.setName('user').setDescription('The user to check').setRequired(false)
    ),

  async execute(ctx) {
    const target = ctx.isSlash
      ? (ctx.interaction.options.getUser('user') ?? ctx.author)
      : (ctx.message.mentions.users.first() ?? ctx.author);

    if (target.bot) {
      const c = new ContainerBuilder()
        .setAccentColor(0xffffff)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(`## ${emoji.aerox.cross} Bots don't earn XP!`)
        );
      return ctx.reply({
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }

    UserService.ensure(target.id, ctx.guildId);
    const profile = UserService.getProfile(target.id, ctx.guildId);

    if (!profile) {
      const c = new ContainerBuilder()
        .setAccentColor(0xffffff)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `## ${emoji.aerox.warning} No data found for **${target.username}**.`
          )
        );
      return ctx.reply({
        components: [c],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }

    const member = ctx.guild?.members.cache.get(target.id)
      ?? await ctx.guild?.members.fetch(target.id).catch(() => null);

    const xpInLevel = profile.xpForNext - profile.remainingXp;
    const pct = Math.floor((xpInLevel / Math.max(1, profile.xpForNext)) * 100);
    const bar = buildProgressBar(xpInLevel, profile.xpForNext, 10);
    const actualVoiceSecs = UserService.getActualVoiceSeconds(target.id, ctx.guildId);
    const rewardRole = await resolveRewardRole(ctx, profile.computedLevel);
    const roleLabel = rewardRole?.name ?? 'None';
    const footerName = ctx.client.user?.username ?? 'AeroX';
    const avatarURL =
      member?.displayAvatarURL({ size: 128, extension: 'png' })
      ?? target.displayAvatarURL({ size: 128, extension: 'png' });

    const container = new ContainerBuilder()
      .setAccentColor(0xffffff)
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              [
                `# ${emoji.aerox.chart} Level Statistics`,
                `## ${emoji.aerox.level} Level : ${profile.computedLevel}`,
                `- **User :** <@${target.id}>`,
                `- **Rank :** #${profile.rank}`,
                `- **XP :** ${formatXP(xpInLevel)} / ${formatXP(profile.xpForNext)}`,
                `- **Role :** ${roleLabel}`,
              ].join('\n')
            )
          )
          .setThumbnailAccessory(
            new ThumbnailBuilder().setURL(avatarURL)
          )
      )
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `**Progress:** \`${bar}\` ${pct}%`,
            `> Text XP: ${formatXP(profile.xp)} | Voice: ${formatDuration(actualVoiceSecs)}`,
          ].join('\n')
        )
      );

    return ctx.reply({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  },
});
