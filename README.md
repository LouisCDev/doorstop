# Doorstop

Closes SSH and RDP ports that are open to the whole internet. Every 15 minutes it checks security group rules in one region, removes any that expose port 22 or 3389 to `0.0.0.0/0` or `::/0`, and emails what it did.

![doorstop architecture on AWS](docs/architecture.png)

**This changes your account.** To keep a rule, tag its security group `doorstop=allow`; IAM also refuses to touch tagged groups. To only report, set `dry_run = true`.

## Deploy

```sh
node --test
terraform -chdir=terraform init && terraform -chdir=terraform apply
```

It emails an existing SNS topic (`topic_name`).

## Cost

About 2,900 short Lambda runs a month, within the free allowances.

## Limits

One region. A rule can be open for up to 15 minutes. Wide ranges that are not `0.0.0.0/0`, such as two halves of the address space, are not detected.
