import {
  EC2Client, paginateDescribeSecurityGroupRules, paginateDescribeSecurityGroups, RevokeSecurityGroupIngressCommand,
} from '@aws-sdk/client-ec2';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { sweep } from './rules.mjs';

const ec2 = new EC2Client({});
const sns = new SNSClient({});
const all = async (paginate, key) => {
  const items = [];
  for await (const page of paginate({ client: ec2 }, {})) items.push(...page[key]);
  return items;
};
const api = {
  groups: () => all(paginateDescribeSecurityGroups, 'SecurityGroups'),
  rules: () => all(paginateDescribeSecurityGroupRules, 'SecurityGroupRules'),
  revoke: (GroupId, id) => ec2.send(new RevokeSecurityGroupIngressCommand({ GroupId, SecurityGroupRuleIds: [id] })),
};

export const handler = async () => {
  const results = await sweep(api, { dryRun: process.env.DRY_RUN === 'true' });
  const acted = results.filter((r) => r.action !== 'allowed by tag');
  if (acted.length) {
    const Message = acted.map((r) => `${r.action}: ${r.name} (${r.group}) ports ${r.ports}`).join('\n');
    await sns.send(new PublishCommand({ TopicArn: process.env.TOPIC_ARN, Subject: 'Doorstop: open admin port', Message }));
  }
  console.log(JSON.stringify(results));
  return results;
};
