export function formatMembershipExpiryReminderMessage(input: {
  gymName: string;
  memberName: string;
  planName: string;
  endsOn: string;
  daysUntil: number;
  paymentPendingApproval?: boolean;
}): string {
  const endsLabel = endsOnLabel(input.endsOn);
  const timing =
    input.daysUntil < 0
      ? `ended on ${endsLabel}`
      : input.daysUntil === 0
        ? `ends today (${endsLabel})`
        : input.daysUntil === 1
          ? `ends tomorrow (${endsLabel})`
          : `ends in ${input.daysUntil} days (${endsLabel})`;

  const lines = [
    `Hi ${input.memberName},`,
    '',
    `Your ${input.planName} membership at ${input.gymName} ${timing}.`,
    '',
  ];

  if (input.paymentPendingApproval) {
    lines.push(
      'Your renewal payment is waiting for gym approval. The owner will mark it paid soon.',
      '',
    );
  } else {
    lines.push(
      'To renew, pay at Billing or the front desk. Your plan activates after the owner approves payment.',
      '',
    );
  }

  lines.push('See you at the gym!');
  return lines.join('\n');
}

function endsOnLabel(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}