
import { Plus } from "lucide-react";

const faqs = [
  {
    question: "What is Pharmatide Labs?",
    answer:
      "Pharmatide Labs is developing an online information platform focused on scientific information, quality documentation and transparency.",
  },
  {
    question: "Where can I find analytical documentation?",
    answer:
      "Reviewed analytical documentation will be available through our Documentation Center as supporting records become available.",
  },
  {
    question: "How is product information reviewed?",
    answer:
      "Product information and technical specifications are subject to scientific and documentation review before publication.",
  },
  {
    question: "Why does the website require age confirmation?",
    answer:
      "Pharmatide Labs requires visitors to confirm that they are at least 21 years of age before accessing the website.",
  },
  {
    question: "When will additional information be available?",
    answer:
      "Additional information will be published as the website development and documentation review progress.",
  },
];

export default function FAQ() {
  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="bg-[#09070d] py-12 md:py-20"
    >
      <div className="site-container">
        <div className="mx-auto mb-8 max-w-2xl text-center md:mb-12">
          <p className="mb-3 text-[11px] font-bold tracking-[0.2em] text-purple-400">
            INFORMATION &amp; SUPPORT
          </p>

          <h2
            id="faq-heading"
            className="text-3xl font-bold tracking-tight text-white md:text-5xl"
          >
            Frequently Asked{" "}
            <span className="text-purple-400">
              Questions
            </span>
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-[#b9afc9] md:text-base">
            Learn more about Pharmatide Labs
            and our website.
          </p>
        </div>

        <div className="mx-auto max-w-3xl space-y-3">
          {faqs.map((faq) => (
            <details
              key={faq.question}
              className="group overflow-hidden rounded-xl border border-[#39264e] bg-[#151020] open:border-purple-500/50"
            >
              <summary
                className="
                  flex min-h-[64px]
                  cursor-pointer list-none
                  items-center justify-between
                  gap-4 px-5 py-4
                  text-sm font-semibold
                  text-white
                  transition-colors
                  hover:bg-purple-500/5
                  md:text-base
                  [&::-webkit-details-marker]:hidden
                "
              >
                <span>{faq.question}</span>

                <Plus
                  size={20}
                  aria-hidden="true"
                  className="shrink-0 text-purple-400 transition-transform group-open:rotate-45"
                />
              </summary>

              <div className="border-t border-[#39264e] px-5 py-5">
                <p className="text-sm leading-7 text-[#b9afc9]">
                  {faq.answer}
                </p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
