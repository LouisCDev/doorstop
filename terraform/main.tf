variable "topic_name" {
  description = "Existing SNS topic that emails the notice"
  type        = string
  default     = "pulse-alerts"
}

variable "dry_run" {
  description = "Report only, without removing rules"
  type        = bool
  default     = false
}

data "aws_sns_topic" "alerts" {
  name = var.topic_name
}

resource "aws_cloudwatch_log_group" "logs" {
  name              = "/aws/lambda/${var.name}"
  retention_in_days = 14
}

resource "aws_iam_role" "lambda" {
  name               = var.name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "lambda" {
  name = "guard"
  role = aws_iam_role.lambda.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ec2:DescribeSecurityGroups", "ec2:DescribeSecurityGroupRules"], Resource = "*" },
      {
        Effect    = "Allow"
        Action    = "ec2:RevokeSecurityGroupIngress"
        Resource  = "arn:aws:ec2:${var.region}:${data.aws_caller_identity.current.account_id}:security-group/*"
        Condition = { StringNotEquals = { "aws:ResourceTag/doorstop" = "allow" } }
      },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.logs.arn}:*" },
      { Effect = "Allow", Action = "sns:Publish", Resource = data.aws_sns_topic.alerts.arn },
    ]
  })
}

resource "aws_lambda_function" "guard" {
  function_name    = var.name
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "handler.handler"
  timeout          = 60
  filename         = data.archive_file.code.output_path
  source_code_hash = data.archive_file.code.output_base64sha256
  environment {
    variables = { TOPIC_ARN = data.aws_sns_topic.alerts.arn, DRY_RUN = tostring(var.dry_run) }
  }
  depends_on = [aws_cloudwatch_log_group.logs]
}

resource "aws_iam_role" "scheduler" {
  name = "${var.name}-scheduler"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "scheduler.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.guard.arn }]
  })
}

resource "aws_scheduler_schedule" "guard" {
  name                = var.name
  schedule_expression = "rate(15 minutes)"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.guard.arn
    role_arn = aws_iam_role.scheduler.arn
  }
}

locals {
  github_statements = [{ Effect = "Allow", Action = ["lambda:UpdateFunctionCode", "lambda:GetFunctionConfiguration"], Resource = aws_lambda_function.guard.arn }]
}
