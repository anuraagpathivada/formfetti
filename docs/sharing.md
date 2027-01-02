# Share designs with your team through Git

Your team already has a Git repository. Give the studio a folder in it, and your designs, case types and components become files there: they travel with a push and a pull, and a pull request shows what changed. No account and no other server is needed.

## Set it up

Each person does this once.

1. Create a folder in your team's repository, for example `formfetti`.
2. Open `.env.local` in the studio's folder (create it if it is not there) and add the full path:

   ```
   STUDIO_TEAM_FOLDER=/Users/you/projects/claims/formfetti
   ```

   On Windows: `STUDIO_TEAM_FOLDER=C:\projects\claims\formfetti`
3. Stop the studio and start it again with `npm start`.
4. Open **My work**. **Team folder** is below your designs.

![My work → Team folder: what to save for your team, what to get from it, and a design you both changed](tutorial/team-folder.jpg)

## Send your work

1. Open **My work → Team folder**. It lists what is new or changed on your side.
2. Untick what you want to keep to yourself. The screens of a ticked case type always go with it.
3. Press **Save … to the folder**.
4. Commit and push with Git, as you do with code. The studio never runs Git.

## Get your team's work

1. Pull with Git.
2. Open **My work → Team folder**, or press **Look again**.
3. Press **Get … from the folder**. The studio makes a backup first and then loads again.

## When both of you changed the same design

The studio does not mix two versions. It lists the design under **To decide**: choose **Keep mine** or **Take the team's**.

If you take the team's, your version of a design stays in its **History**. A case type, component or kit has no history: your version of it is in the backup the studio just made (**My work → Backups**).

If Git itself reports a conflict in one of these files, keep one whole side: `git checkout --ours <file>` or `git checkout --theirs <file>`. Until then the studio names the file and leaves it alone.

To work on the same screen at the same time, duplicate the design and give the copy your own name.

## Good to know

- **Deleting:** something deleted on one side is never deleted on the other. It is listed without a tick, and **Stop listing** hides it. To remove it for everyone, delete the file in Git and the design in each studio.
- **Code in components is never trusted because it is in the folder.** Each person approves a component in their own studio before it can be published.
- **What is in the files:** the designs as you see them, including labels and sample values. A screen recorded from Pega can hold text from the case you recorded: look before you push to a shared repository.
- **Not in the files:** your Pega connection, client secrets, AI key, version history and publish history.
- The made-up sample claim is not shared. In the online studio, teams share through a team space instead.
