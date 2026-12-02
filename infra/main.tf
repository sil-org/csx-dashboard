resource "aws_amplify_app" "dashboard" {
  name         = var.app_name
  platform     = "WEB"

  # The GitHub connection was made in the Amplify console (GitHub App / OAuth), so Terraform
  # does not manage the repository or any token. This app is brought under Terraform with
  # `terraform import` (see README). `name` must match the app's name in the console.

  enable_branch_auto_build = true

  environment_variables = {
    VITE_SUPABASE_URL      = var.supabase_url
    VITE_SUPABASE_ANON_KEY = var.supabase_anon_key
    VITE_SSO_PROVIDER_ID   = var.sso_provider_id
  }


  # Single-page-app fallback (harmless now, needed if routes are added later).
  custom_rule {
    source = "</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>"
    target = "/index.html"
    status = "200"
  }

  lifecycle {
    ignore_changes = [repository, access_token, oauth_token, build_spec]
  }
}

resource "aws_amplify_branch" "main" {
  app_id            = aws_amplify_app.dashboard.id
  branch_name       = var.github_branch
  stage             = "PRODUCTION"
  framework         = "React"
  enable_auto_build = true
}
