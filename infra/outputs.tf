output "app_id" {
  value = aws_amplify_app.dashboard.id
}

output "url" {
  value = "https://${aws_amplify_branch.main.branch_name}.${aws_amplify_app.dashboard.default_domain}"
}
