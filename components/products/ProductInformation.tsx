
import { FileText, FlaskConical } from "lucide-react";

interface Specification {
  label: string;
  value: string;
}

interface ProductInformationProps {
  name: string;
  description: string;
  specifications: Specification[];
}

export default function ProductInformation({
  name,
  description,
  specifications,
}: ProductInformationProps) {
  return (
    <section className="rounded-2xl border border-[#39264e] bg-[#110d19] p-5 md:p-8">
      <div className="mb-6 flex items-center gap-3">
        <FlaskConical
          size={26}
          className="text-purple-400"
          aria-hidden="true"
        />

        <h2 className="text-xl font-bold text-white md:text-2xl">
          {name}
        </h2>
      </div>

      <p className="text-sm leading-7 text-[#b9afc9] md:text-base">
        {description}
      </p>

      <div className="mt-8">
        <div className="mb-4 flex items-center gap-3">
          <FileText
            size={22}
            className="text-purple-400"
            aria-hidden="true"
          />

          <h3 className="text-lg font-semibold text-white">
            Technical Specifications
          </h3>
        </div>

        {specifications.length > 0 ? (
          <dl className="overflow-hidden rounded-xl border border-[#39264e]">
            {specifications.map((specification) => (
              <div
                key={specification.label}
                className="grid gap-2 border-b border-[#39264e] px-4 py-4 last:border-b-0 sm:grid-cols-2"
              >
                <dt className="text-sm font-medium text-purple-300">
                  {specification.label}
                </dt>

                <dd className="break-words text-sm leading-relaxed text-white">
                  {specification.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="rounded-xl border border-[#39264e] bg-[#1b1428] p-4 text-sm text-[#b9afc9]">
            Technical documentation is pending review.
          </p>
        )}
      </div>
    </section>
  );
}
