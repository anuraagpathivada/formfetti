# Try a design on a real case

See your design on a step of a real case before you publish anything. **Run in Pega** opens a second page, the runner. It draws
the case with Pega's own React SDK and puts your design on the step it fits.

> This is a **real case**. Submitting a step saves its values. Use a development server.

## Set it up once

1. In Pega, make the runner's OAuth client: [the clicks in Dev Studio](installing.md#step-6-create-the-runners-client-in-pega).
   Give it the [redirect address](pega-setup.md#oauth-clients) of your Pega version.
2. In the studio, click **Connect** and open **Run in Pega** at the bottom of that window.
3. **SDK client ID**: paste the client's ID.
4. **Case type to run**: the class of your case type, such as `MyOrg-MyApp-Work-Claim`. The **Case type** list in the same window
   shows each class in brackets.

## Run it

1. Open your design and choose **Publish → Run in Pega**. The runner opens in a new tab. Nothing opens? Allow pop-ups for the
   studio.
2. The first time, the runner asks whether to sign in to your Pega server. Check the address and choose **OK**.
3. Sign in to Pega as yourself and start a case.
4. Go to the step your design is for, fill it in and submit.

![Run in Pega: the first step of a claim drawn as the design, with the fields of the Pega view](tutorial/run-design-layout.jpg)

Keep both tabs open. Change the design in the studio, go back to the runner, and it shows the latest version.

## When you see Pega's form instead

Your design takes over a step when both are true:

- every field of the design is an editable field of that step;
- every other field of the step has a place. Add a **Pega region** to the design, and Pega draws them there.

If not, you see Pega's own form, with the rest of your design below it under *Design components*. Templates you have already
published are drawn from your latest design.

Something else went wrong? [Look up the message](troubleshooting.md#run-in-pega).
