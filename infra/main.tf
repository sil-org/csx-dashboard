resource "aws_amplify_app" "dashboard" {
  name         = var.app_name
  repository   = var.github_repository
  access_token = var.github_token
  platform     = "WEB"

  # build_spec is left unset on purpose: Amplify uses amplify.yml from the repo root.

  enable_branch_auto_build = true

  environment_variables = {
    VITE_SUPABASE_URL      = var.supabase_url
    VITE_SUPABASE_ANON_KEY = var.supabase_anon_key
  }

  enable_basic_auth      = var.basic_auth != null
  basic_auth_credentials = var.basic_auth == null ? null : base64encode(var.basic_auth)

  # Single-page-app fallback (harmless now, needed if routes are added later).
  custom_rule {
    source = "</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>"
    target = "/index.html"
    status = "200"
  }
}

resource "aws_amplify_branch" "main" {
  app_id            = aws_amplify_app.dashboard.id
  branch_name       = var.github_branch
  stage             = "PRODUCTION"
  framework         = "React"
  enable_auto_build = true
}
