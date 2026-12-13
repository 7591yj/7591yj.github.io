export type Locale = "en" | "ja";
export const criteria = {
  en: [
    {
      name: "Customer problem",
      question: "Who has this problem, and what evidence supports it?",
      evidence:
        "Office workers in our neighborhood have short lunch breaks and wait in long takeaway lines.",
      finding:
        "A customer and a problem are named, but the proposal gives no interviews or measurements.",
      revision:
        "Interview nearby workers and measure lunchtime waits at existing shops.",
    },
    {
      name: "Feasibility",
      question: "How will the proposed solution work?",
      evidence:
        "We will open a takeaway lunch shop with a small daily menu and online preorders.",
      finding:
        "The service is described, but the proposal does not show how many meals the kitchen can prepare during the lunch rush.",
      revision:
        "Test a lunch service and record preparation time, staffing needs, and meals served per hour.",
    },
    {
      name: "Business model",
      question: "Who pays, and what do they buy?",
      evidence:
        "We will sell lunch sets to nearby office workers, with a discount for weekly preorders.",
      finding:
        "The customer and offer are clear. Meal prices, ingredient costs, rent, and the effect of the discount are missing.",
      revision:
        "Estimate the margin per meal and the daily sales needed to cover rent and wages, including discounted orders.",
    },
  ],
  ja: [
    {
      name: "顧客の課題",
      question: "誰の課題で、どのような根拠があるか？",
      evidence:
        "近隣の会社員は昼休みが短く、持ち帰りの昼食を買うために長い列で待っている。",
      finding: "顧客と課題は書かれているが、ヒアリングや計測の結果がない。",
      revision: "近隣の会社員に話を聞き、既存の店で昼時の待ち時間を計測する。",
    },
    {
      name: "実現可能性",
      question: "提案した仕組みは、どう動くか？",
      evidence:
        "日替わりの少数メニューとオンラインの事前注文に対応した、持ち帰りのランチ店を開く。",
      finding:
        "サービスの内容は書かれているが、昼時の混雑中に何食を用意できるかは示されていない。",
      revision:
        "昼食販売を試し、調理時間、必要な人数、1時間あたりの提供数を記録する。",
    },
    {
      name: "事業モデル",
      question: "誰が、何に対して支払うか？",
      evidence:
        "近隣の会社員にランチセットを販売し、1週間分の事前注文には割引を適用する。",
      finding:
        "顧客と商品は明確だが、販売価格、食材費、家賃、割引の影響が書かれていない。",
      revision:
        "割引注文も含めて1食あたりの利益を見積もり、家賃と人件費を賄うために必要な1日の販売数を示す。",
    },
  ],
};
export function bizLenzDemoCopy(locale: Locale) {
  const ja = locale === "ja";
  return {
    title: ja
      ? "評価基準と根拠を対応させる"
      : "How one excerpt reads under different criteria",
  };
}

export function initBizLenzDemos() {
  document
    .querySelectorAll<HTMLElement>("[data-bizlenz-demo]")
    .forEach((root) => {
      if (root.dataset.ready) return;
      root.dataset.ready = "true";
      const locale: Locale = root.dataset.locale === "ja" ? "ja" : "en";
      const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
        root.querySelector<T>(selector)!;
      const text = (selector: string, value: string) => {
        find(selector).textContent = value;
      };
      root.addEventListener("click", (event) => {
        const button = (event.target as Element).closest<HTMLButtonElement>(
          "button[data-choice]",
        );
        if (!button || !root.contains(button) || button.disabled) return;
        const index = Number(button.dataset.choice);
        const entry = criteria[locale][index];
        root
          .querySelectorAll<HTMLButtonElement>("[data-choice]")
          .forEach((option) =>
            option.setAttribute("aria-pressed", String(option === button)),
          );
        root
          .querySelectorAll<HTMLElement>("[data-evidence]")
          .forEach((element, i) => {
            const content = document.createElement(
              i === index ? "mark" : "span",
            );
            content.textContent = criteria[locale][i].evidence + " ";
            element.replaceChildren(content);
          });
        text("[data-question]", entry.question);
        text("[data-finding]", entry.finding);
        text("[data-revision]", entry.revision);
      });
    });
}
