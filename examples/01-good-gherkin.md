Feature: Password reset by email

As a registered customer who has forgotten my password
I want to reset it using a link sent to my email
So that I can get back into my account without calling support

Scenario: Request a reset link
  Given I am on the sign-in page
  When I choose "Forgot password" and enter my registered email address
  Then I see "If that email is registered, we've sent a reset link"
  And an email with a single-use reset link is sent within 2 minutes

Scenario: Unregistered email
  When I enter an email address that is not registered
  Then I see the same message as for a registered email
  And no email is sent

Scenario: Use the link
  Given I have a reset link less than 30 minutes old
  When I open it and enter a new password that meets the password policy
  Then my password is changed, all my other sessions are signed out
  And I receive a confirmation email

Scenario: Expired or used link
  When I open a link that is older than 30 minutes or already used
  Then I see "This link has expired" and an option to request a new one

Notes: password policy is the existing one (12+ chars, not in breached list). Rate limit: 5 requests per email per hour.
