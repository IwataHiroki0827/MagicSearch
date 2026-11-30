# MagicSearch を Marketplace に公開する手順

laxshmate の名前で VS Code Marketplace に公開するための手順書。2026-11-30 に公式の手順を確認して書いた。

- 公式: [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- 公式: [Trusted Publishing(Microsoft Learn)](https://aka.ms/vsm/trustedpublishing)
- Azure DevOps の告知: [Retirement of Global Personal Access Tokens](https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops/)

## 今の状態(2026-11-30)

| 項目 | 状態 |
|---|---|
| リポジトリ | [laxshmate/MagicSearch](https://github.com/laxshmate/MagicSearch)(public) |
| 拡張の ID | `laxshmate.laxshmate-magicsearch`(`package.json` の `publisher` が `laxshmate`、`name` が `laxshmate-magicsearch`)。旧版と同じ `name`(`magicsearch`)は、公開者が違っても Marketplace で重複として断られた(2026-11-30) |
| 公開する版 | 1.0.0(`laxshmate-magicsearch-1.0.0.vsix`)。別の拡張なので、版は 1.0.0 から始める |
| Marketplace の公開者 `laxshmate` | 作成済み(2026-11-30)。拡張はまだ上げていない |
| 旧版 | `Roki.magicsearch`(1.2.1 まで公開済み、30 インストール)。別の拡張として残っている。表示名を `OldSearchTool` にした 1.2.3 を用意した(6 章) |

公開者が変わると Marketplace では**別の拡張**になる。旧版を入れている人には、新しい版が自動では届かない(6 章)。

## 全体の流れ

| 段 | すること | 誰が | Azure DevOps |
|---|---|---|---|
| 1 | laxshmate の Microsoft アカウントを作る | laxshmate の管理者 | 要らない |
| 2 | Marketplace に公開者 `laxshmate` を作る | laxshmate の管理者 | 要らない |
| 3 | 最初の版(VSIX)を手で上げる | laxshmate の管理者 | 要らない |
| 4 | 以後の版を GitHub Actions で自動公開する(Trusted Publishing) | 管理者が設定、以後は自動 | 要らない |
| 5 | (代わりの方法)Azure DevOps のトークンで手元から公開する | 必要なときだけ | **要る** |
| 6 | 旧版 `Roki.magicsearch` を「非推奨」にする | 旧版の持ち主 | 要らない |

Azure DevOps(トークンを作る場所)が要るのは 5 だけ。1〜4 は Microsoft アカウントだけで進められる。
Azure の有料のサブスクリプションは、どの段でも要らない。

---

## 1. laxshmate の Microsoft アカウントを作る

Marketplace の公開者は Microsoft アカウントで管理する(Azure・Azure DevOps も同じアカウント)。

1. https://account.microsoft.com を開き、「アカウントを作成」を選ぶ
2. メールアドレスに **laxshmate@gmail.com** を使う(新しい outlook.com のアドレスは作らない。チームで受け取れるアドレスにする)
3. Gmail に届く確認コードを入れ、パスワードと生年月日などを入れて作る
4. 2 段階認証を有効にする(公開者を乗っ取られると、誰でも拡張を差し替えられるため)

注意: 個人の Microsoft アカウントでは作らない。作った人しか公開者を管理できなくなる。

## 2. Marketplace に公開者を作る

1. https://marketplace.visualstudio.com/manage を開き、1 のアカウントでサインインする
2. **Create publisher** を選ぶ
3. 次を入れて作る(ほかの欄は空でよい)

| 欄 | 入れる値 | 注意 |
|---|---|---|
| ID | `laxshmate` | 拡張の URL と ID に入る。**後から変えられない**。使われていて作れないときは、別の ID にして `package.json` の `publisher` を同じ値に直し、VSIX を作り直す |
| Name | `laxshmate` | 表示名。後から変えると「確認済みの公開者」の印が外れる |

公開者のページ(**Members**)で、ほかの管理者を足せる。1 人だけにしない。

## 3. 最初の版を手で上げる

1. VSIX を作る(すでにあれば飛ばす)
   ```
   npm ci
   npx @vscode/vsce package
   ```
   `magicsearch-<版>.vsix` ができる。`npx @vscode/vsce ls` で、`src/`・`node_modules/` が入っておらず、`media/` と `dist/` が入っていることを確かめる
2. https://marketplace.visualstudio.com/manage の公開者 `laxshmate` で **New extension → Visual Studio Code** を選ぶ
3. VSIX を選んで上げる。審査(自動の検査)に数分かかる
4. 公開を確かめる
   ```
   npx @vscode/vsce show laxshmate.laxshmate-magicsearch
   ```
   版が出ること、Marketplace のページで README の画像が出ること(リポジトリが public であること)、アイコンが新しいことを見る

## 4. 以後の版を GitHub Actions で自動公開する(Trusted Publishing)

トークン(パスワードの代わりの文字列)を保存せずに、GitHub Actions から公開する。トークンの期限切れや漏れの心配が無い。

### 4.1 Marketplace 側の設定(最初の 1 回)

1. https://marketplace.visualstudio.com/manage で公開者 `laxshmate` を開き、**Trusted Publishing** を選ぶ
2. **Create** を開き、次を入れて作る

| 欄 | 値 |
|---|---|
| Policy name | `Release workflow` |
| Repository owner | `laxshmate` |
| Repository | `MagicSearch` |
| Workflow | `publish.yml` |
| Environment | 空のまま |

### 4.2 公開の仕方(毎回)

リポジトリの `.github/workflows/publish.yml` が公開する。

1. `package.json` の `version` と `CHANGELOG.md` を新しい版にして、main にマージする
2. GitHub の **Actions → Publish to Marketplace → Run workflow** を押す(または `v1.0.1` のようなタグを push する)
3. 版の番号とタグが合わないときは、ワークフローが公開の前に止まる
4. 3 の 4 と同じく、`npx @vscode/vsce show laxshmate.laxshmate-magicsearch` で確かめる

ワークフローの中身: 依存を入れる → 単体テスト → `npx @vscode/vsce publish --oidc`(GitHub が発行する 15 分だけ使える証明書で公開する)。

## 5. (代わりの方法)Azure DevOps のトークンで手元から公開する

4 が使えないときだけ使う。

**注意: この方法で使う「すべての組織で使えるトークン(global PAT)」は廃止が決まっている。**
公式の手順書は 2026-12-01 に廃止と書き、Azure DevOps のブログは延期して 2027-01-27 に完全に使えなくなると書いている(2026-11-30 時点)。
1 つの組織だけで使えるトークンで公開できるかは、公式に書かれていない。

1. https://dev.azure.com を 1 のアカウントで開き、組織(organization)を作る(名前は `laxshmate` など。無料)
2. 右上の **User settings → Personal access tokens → New Token**
3. 次を入れて **Create**、表示された文字列を控える(二度と表示されない)

| 欄 | 値 |
|---|---|
| Name | `vsce-publish` など |
| Organization | **All accessible organizations** |
| Expiration | 短く(30 日など) |
| Scopes | **Custom defined → Show all scopes → Marketplace → Manage** |

4. 手元で公開する
   ```
   npx @vscode/vsce login laxshmate     # トークンを聞かれるので貼る
   npx @vscode/vsce publish             # 版を上げてから
   ```
5. トークンはファイルやコミットに書かない。使い終わったら、同じ画面で取り消す(Revoke)

## 6. 旧版 `Roki.magicsearch` の扱い

新しい版が公開できたら、旧版を「非推奨、移行先は `laxshmate.laxshmate-magicsearch`」にする。

- VS Code は非推奨の拡張に警告の印を出し、移行先があれば **Migrate** ボタンを出す(Marketplace のページには、まだ出ない)
- 頼み方: 公式の [Deprecated extensions のスレッド](https://github.com/microsoft/vscode-discussions/discussions/1) にコメントする(旧版の ID と移行先の ID。書き方はスレッドの先頭の説明に従う)
- 旧版の 1.2.3 を用意した(枝 `chore/roki-oldsearchtool`)。表示名を `OldSearchTool` にして「MagicSearch」の表示名を空け、README の冒頭に移行先(`laxshmate.laxshmate-magicsearch`)を書いた。旧公開者 `Roki` の管理画面の **Update** でこの VSIX を上げる(Marketplace で「MagicSearch」が 2 つ並ばないように。表示名の重複が断られるかは確かめていない)
- 旧版を取り下げる(unpublish)と、すでに入れている人には残るが、新しく入れられなくなる。削除(remove)は名前が永久に使えなくなるので、しない

## 7. 確認済みの公開者(青い印)

Marketplace に 6 か月以上拡張を出していて、6 か月以上前に登録したドメインを持っていれば申請できる。
公開者の **Details → Verified domain** にドメインを入れ、DNS に TXT レコードを足す。今は条件を満たさないので、後で。

## 困ったとき

| 症状 | 見るところ |
|---|---|
| Create publisher で ID が使えない | 別の ID にし、`package.json` の `publisher` を合わせて VSIX を作り直す |
| `vsce` が 401 / 403 | トークンの Organization が **All accessible organizations** か、Scopes が **Marketplace (Manage)** か、公開者を作ったのと同じアカウントで作ったトークンか |
| ワークフローの公開が失敗する | 4.1 の Repository owner・Repository・Workflow が一字一句合っているか。ワークフローに `id-token: write` があるか |
| README の画像が出ない | リポジトリが public か。`npx @vscode/vsce package` の後、VSIX の中の `extension/readme.md` の画像の URL が `https://github.com/laxshmate/MagicSearch/raw/HEAD/...` か |
